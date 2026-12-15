#!/usr/bin/env python3
"""Queue-Watch (#1349): ereignisgetriebene Zustellung an Rollen und Clients.

Der Watch liest ein GitHub-Ereignis, bestimmt aus den `an:`-Labels die
Empfänger und schreibt je Empfänger genau einen kompakten Kommentar mit dem
passenden Abschnitt (`Auftrag`, `Übergabe`, `Prüfbericht`, `Blockiert`).

Regeln:

- Zeitpläne werden nicht verwendet; der Watch läuft nur auf Ereignisse.
- Rollen- und Client-Label wirken zusammen: `an:GW-CODE` + `an:claude` heißt
  genau diese Kombination; nur `an:GW-CODE` heißt alle Clients der Rolle.
- `an:alle` setzt nur GW-CODEBOSS; von anderen wird es ignoriert und im Lauf
  protokolliert.
- Ohne `an:`-Label wird nichts zugestellt.
- Bot-Kommentare und eigene Marker lösen keine Zustellung aus; je
  Ereignis-ID und Empfänger gibt es höchstens eine Zustellung.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from email.parser import Parser

ROLES = ("GW-CODE", "GW-CODE-2", "GW-AGENT", "GW-CODEBOSS", "GW-MERGE", "GW-PLAN")
CLIENTS = ("claude", "gpt", "openhands")
HEADINGS = ("Auftrag", "Übergabe", "Prüfbericht", "Blockiert")
MARKER = "gw-queue-watch"
DEFAULT_CODEBOSS_LOGINS = ("ploeffler",)
BOT_LOGINS = ("github-actions", "openhands", "dependabot", "codex")
BLOCK_LIMIT = 1200
MAX_RATE_RETRIES = 3

_HEADING = re.compile(r"(?m)^#{1,6}\s+(" + "|".join(HEADINGS) + r")\s*$")
_ANY_HEADING = re.compile(r"(?m)^#{1,6}\s+\S")


def split_labels(labels):
    """Labels in Rollen und Clients trennen; Unbekanntes fällt weg."""
    roles, clients, broadcast = [], [], False
    for label in labels or ():
        name = label.get("name") if isinstance(label, dict) else str(label)
        if not name or not name.startswith("an:"):
            continue
        value = name[3:]
        if value == "alle":
            broadcast = True
        elif value in ROLES and value not in roles:
            roles.append(value)
        elif value in CLIENTS and value not in clients:
            clients.append(value)
    return roles, clients, broadcast


def codeboss_logins(explicit=None):
    """Erlaubte Absender für `an:alle`: Variable, Parameter, Rückfall."""
    if explicit:
        return tuple(explicit)
    raw = os.environ.get("CODEBOSS_LOGIN", "")
    found = tuple(part.strip() for part in raw.split(",") if part.strip())
    return found or DEFAULT_CODEBOSS_LOGINS


def recipients(labels, actor, allowed_alle=None):
    """Empfänger als Liste von `{"role": ..., "client": ...}`.

    `client` ist `None`, wenn die Zustellung an alle Clients der Rolle geht.
    """
    roles, clients, broadcast = split_labels(labels)
    if broadcast:
        if actor in codeboss_logins(allowed_alle):
            return [{"role": role, "client": None} for role in ROLES]
        return []
    if not roles and not clients:
        return []
    if roles and not clients:
        return [{"role": role, "client": None} for role in roles]
    if clients and not roles:
        return [{"role": role, "client": client} for role in ROLES for client in clients]
    return [{"role": role, "client": client} for role in roles for client in clients]


def block(text, limit=BLOCK_LIMIT):
    """Nur der erste passende Abschnitt; ohne Überschrift der erste Absatz."""
    body = (text or "").strip()
    if not body:
        return ""
    match = _HEADING.search(body)
    if match:
        rest = body[match.end():]
        following = _ANY_HEADING.search(rest)
        section = rest[: following.start()] if following else rest
        return _cut(section.strip(), limit)
    first = re.split(r"\n\s*\n", body, maxsplit=1)[0].strip()
    return _cut(first, limit)


def _cut(text, limit):
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def marker(event_id, role, client=None):
    return f"<!-- {MARKER}: {event_id}:{role}:{client or '*'} -->"


def is_bot(sender):
    """Bot-Kommentare und eigene Marker lösen nichts aus."""
    login = (sender or "").lower()
    if not login:
        return True
    if login.endswith("[bot]") or login.endswith("-bot"):
        return True
    return login in BOT_LOGINS


def is_own_marker(text):
    return MARKER in (text or "")


def dedupe(comments, marker_text):
    """Wahr, wenn derselbe Marker schon als Kommentar existiert."""
    for comment in comments or ():
        body = comment.get("body") if isinstance(comment, dict) else str(comment)
        if body and marker_text in body:
            return True
    return False


def delivered(comments, event_id, role):
    """Rollenweite Sperre: eine Zustellung je Ereignis und Rolle."""
    needle = f"{MARKER}: {event_id}:{role}:"
    for comment in comments or ():
        body = comment.get("body") if isinstance(comment, dict) else str(comment)
        if body and needle in body:
            return True
    return False


def event_id(payload):
    """Stabile Kennung des Ereignisses; `edited` erzeugt bewusst eine neue."""
    if payload.get("comment"):
        return f"comment-{payload['comment'].get('id')}"
    if payload.get("review"):
        return f"review-{payload['review'].get('id')}"
    if payload.get("workflow_run"):
        return f"run-{payload['workflow_run'].get('id')}"
    if payload.get("issue"):
        issue = payload["issue"]
        return f"issue-{issue.get('number')}-{payload.get('action')}-{issue.get('updated_at')}"
    return f"dispatch-{payload.get('run_id', 'manual')}"


def source_text(payload):
    if payload.get("comment"):
        return payload["comment"].get("body") or ""
    if payload.get("review"):
        return payload["review"].get("body") or ""
    if payload.get("issue"):
        return payload["issue"].get("body") or ""
    return ""


def source_number(payload):
    for key in ("issue", "pull_request"):
        item = payload.get(key) or {}
        if item.get("number"):
            return item["number"]
    review = payload.get("review") or {}
    if review.get("pull_request_url"):
        tail = review["pull_request_url"].rstrip("/").rsplit("/", 1)[-1]
        if tail.isdigit():
            return int(tail)
    return None


def actor_of(payload):
    return ((payload.get("sender") or {}).get("login")) or ""


def plan(payload, comments=None, allowed_alle=None, dry_run=False):
    """Zustellplan als reines Dict; ohne Netzwerk und ohne Seiteneffekte."""
    number = source_number(payload)
    labels = ((payload.get("issue") or {}).get("labels")) or ((payload.get("pull_request") or {}).get("labels")) or []
    actor = actor_of(payload)
    result = {
        "event_id": event_id(payload),
        "number": number,
        "actor": actor,
        "dry_run": dry_run,
        "block": block(source_text(payload)),
        "recipients": [],
        "skipped": [],
    }
    if not number:
        result["skipped"].append("kein Issue-Bezug")
        return result
    if (payload.get("sender") or {}).get("type") == "Bot" or is_bot(actor):
        result["skipped"].append(f"Auslöser ist ein Bot ({actor})")
        return result
    if is_own_marker(source_text(payload)):
        result["skipped"].append("eigener Marker")
        return result
    roles, clients, broadcast = split_labels(labels)
    if broadcast and actor not in codeboss_logins(allowed_alle):
        result["skipped"].append(f"an:alle von {actor} ignoriert")
        return result
    for entry in recipients(labels, actor, allowed_alle):
        role, client = entry["role"], entry["client"]
        mark = marker(result["event_id"], role, client)
        if client is None:
            already_delivered = delivered(comments, result["event_id"], role)
        else:
            all_clients = marker(result["event_id"], role)
            already_delivered = dedupe(comments, mark) or dedupe(comments, all_clients)
        if already_delivered:
            result["skipped"].append(f"{role}/{client or '*'} schon zugestellt")
            continue
        result["recipients"].append({"role": role, "client": client, "marker": mark})
    if not result["recipients"] and not result["skipped"]:
        result["skipped"].append("keine an:-Labels")
    return result


def delivery_body(entry, plan_dict):
    client = entry["client"] or "alle Clients"
    head = f"**Zustellung an {entry['role']} ({client})** · Ereignis `{plan_dict['event_id']}`"
    text = plan_dict["block"] or "_kein Block im Ereignis gefunden_"
    return f"{entry['marker']}\n{head}\n\n{text}\n"


def _rate_limit_delay(status, headers, error):
    if status not in (403, 429):
        return None
    retry_after = headers.get("Retry-After", "")
    reset = headers.get("X-RateLimit-Reset", "")
    exhausted = headers.get("X-RateLimit-Remaining") == "0"
    delays = []
    if retry_after.isdecimal():
        delays.append(int(retry_after))
    if exhausted and reset.isdecimal():
        delays.append(int(reset) - time.time())
    if delays:
        return max(1, *delays)
    if status == 429 or exhausted or "rate limit" in error.lower():
        return 60
    return None


def gh(path, method="GET", fields=None):
    cmd = ["gh", "api", "--include", "-X", method, path]
    for key, value in (fields or {}).items():
        cmd += ["-f", f"{key}={value}"]
    for attempt in range(MAX_RATE_RETRIES + 1):
        out = subprocess.run(cmd, capture_output=True, text=True, check=False)
        head, _, body = out.stdout.partition("\n\n")
        status_line, _, header_text = head.partition("\n")
        headers = Parser().parsestr(header_text, headersonly=True)
        if out.returncode == 0:
            return json.loads(body) if body.strip() else {}, headers
        error = out.stderr.strip() or status_line or "GitHub-REST-Aufruf fehlgeschlagen"
        status = re.match(r"HTTP/\S+ (\d{3})", status_line)
        delay = _rate_limit_delay(int(status[1]), headers, error) if status else None
        if delay is None or attempt == MAX_RATE_RETRIES:
            raise RuntimeError(error[:300])
        delay *= 2 ** attempt
        print(f"GitHub-Begrenzung: erneuter Versuch in {delay:.0f} Sekunden", file=sys.stderr)
        time.sleep(delay)


def comments_of(repo, number):
    path = f"repos/{repo}/issues/{number}/comments?per_page=100"
    comments = []
    while path:
        page, headers = gh(path)
        comments.extend(page)
        following = re.search(r'<([^>]+)>; rel="next"', headers.get("Link", ""))
        path = following[1] if following else None
    return comments


def post(repo, plan_dict):
    posted = []
    for entry in plan_dict["recipients"]:
        if plan_dict["dry_run"]:
            posted.append(f"trocken {entry['role']}/{entry['client'] or '*'}")
            continue
        if posted:
            time.sleep(1)
        gh(f"repos/{repo}/issues/{plan_dict['number']}/comments", "POST",
           {"body": delivery_body(entry, plan_dict)})
        posted.append(f"zugestellt {entry['role']}/{entry['client'] or '*'}")
    return posted


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", "ploeffler/GhostWriter"))
    parser.add_argument("--event", default=os.environ.get("GITHUB_EVENT_PATH"))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--comments", help="Kommentare als JSON-Datei statt von GitHub")
    parser.add_argument("--print-plan", action="store_true")
    args = parser.parse_args(argv)

    if not args.event or not os.path.exists(args.event):
        print("kein Ereignis übergeben", file=sys.stderr)
        return 2
    with open(args.event, encoding="utf-8") as handle:
        payload = json.load(handle)

    result = plan(payload, dry_run=args.dry_run)
    if result["recipients"] and not args.dry_run:
        if args.comments:
            with open(args.comments, encoding="utf-8") as handle:
                existing = json.load(handle)
        else:
            existing = comments_of(args.repo, result["number"])
        result = plan(payload, existing, dry_run=args.dry_run)

    if args.print_plan or args.dry_run:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    for line in result["skipped"]:
        print(f"übersprungen: {line}")
    for line in post(args.repo, result):
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
