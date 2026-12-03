"""
title: GhostWriter GitHub
description: GitHub lesen und Aufgaben als gemeinsamen Commit speichern.
version: 1.8.0
requirements: requests,pydantic,pyyaml
"""
import asyncio
import base64
import contextvars
import datetime
import hashlib
import hmac
import json
import re
import sqlite3
import time
from pathlib import Path
from typing import Literal, Optional
from urllib.parse import quote

import requests
import yaml
from pydantic import BaseModel, Field


# BEGIN GENERATED REVIEW AUTHORITY
# Erzeugt aus scripts/approval_authority.py; nicht von Hand ändern.
class ReviewAuthority:
    """Der API-Aufrufer liefert ausschließlich Antworten von api.github.com.

    Identität kommt aus /user bzw. review.user, niemals aus by oder Git-Autoren.
    Delegation ist ein ausdrücklicher, weiterhin gültiger Eigentümer-Review.
    """
    def __init__(self, api, repository):
        if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repository):
            raise ValueError('GitHub-Repository fehlt oder ist ungültig')
        self.api, self.repository = api, repository
        self.root = '/repos/' + repository
        self.info = api(self.root)
        if (not isinstance(self.info, dict) or type(self.info.get('id')) is not int
                or str(self.info.get('full_name', '')).casefold() != repository.casefold()):
            raise ValueError('GitHub-Repository konnte nicht verifiziert werden')
        self.repository = self.info['full_name']
        self.root = '/repos/' + self.repository
        self.cache = {}

    @staticmethod
    def person(user):
        return (isinstance(user, dict) and user.get('type') == 'User'
                and type(user.get('id')) is int and user['id'] > 0
                and isinstance(user.get('login'), str)
                and re.fullmatch(r'[A-Za-z0-9-]+', user['login']))

    def owner(self, user):
        owner = self.info.get('owner') or {}
        if not self.person(user):
            return False
        if owner.get('type') == 'User':
            return user['id'] == owner.get('id')
        # Für Organisationen keine bloßen Schreib-/Maintainerrechte als Eigentum
        # ausgeben. Ein aktiver Organisationsinhaber muss über GitHub belegbar sein.
        if owner.get('type') == 'Organization':
            key = ('owner', user['id'])
            if key not in self.cache:
                result = self.api('/orgs/' + owner['login'] + '/memberships/' + user['login'])
                self.cache[key] = (result.get('state') == 'active' and result.get('role') == 'admin'
                                   and (result.get('user') or {}).get('id') == user['id'])
            return self.cache[key]
        return False

    def review(self, receipt):
        if (not isinstance(receipt, dict)
                or any(type(receipt.get(k)) is not int or receipt[k] <= 0
                       for k in ('pull_request', 'review_id'))):
            raise ValueError('GitHub-Reviewnachweis fehlt oder ist ungültig')
        key = (receipt['pull_request'], receipt['review_id'])
        if key not in self.cache:
            path = self.root + '/pulls/' + str(key[0]) + '/reviews/' + str(key[1])
            review = self.api(path)
            if (not isinstance(review, dict) or review.get('id') != key[1]
                    or review.get('state') not in ('APPROVED', 'COMMENTED')
                    or not review.get('submitted_at') or not self.person(review.get('user'))
                    or not re.fullmatch(r'[0-9a-f]{40}', str(review.get('commit_id', '')))
                    or review.get('pull_request_url') != 'https://api.github.com' + self.root + '/pulls/' + str(key[0])):
                raise ValueError('Review nicht abgegeben, zurückgenommen oder nicht persönlich zuordenbar')
            # Reviewtexte sind veränderbar. Daher zusätzlich den unveränderten
            # Originalreview verifizieren; ein unter fremdem Namen bearbeiteter
            # Text darf keine Eigentümer-Bevollmächtigung erzeugen.
            node_id = review.get('node_id')
            if not isinstance(node_id, str) or not node_id:
                raise ValueError('Originalreview nicht verifizierbar')
            query = """query($id:ID!){node(id:$id){... on PullRequestReview{
                id state body lastEditedAt editor{login ... on User{databaseId}} author{login ... on User{databaseId}}
                commit{oid} pullRequest{number repository{databaseId nameWithOwner}}}}}"""
            try:
                response = self.api('/graphql', {'query': query, 'variables': {'id': node_id}})
            except Exception:
                # GraphQL nicht erreichbar (z. B. Claude-Code-Cloud-Sitzung, nur REST).
                # Ersatzweg ausschließlich über die REST-Daten des Reviews selbst.
                response = None
            if response is None:
                self.rest_original(review, key)
            else:
                self.graphql_original(response, review, key, node_id)
            def unique(pairs):
                value = dict(pairs)
                if len(value) != len(pairs):
                    raise ValueError('Mehrdeutiger Reviewtext')
                return value
            try:
                body = json.loads(review.get('body') or '', object_pairs_hook=unique)
            except (ValueError, TypeError):
                raise ValueError('Review enthält keinen ausdrücklichen GhostWriter-Nachweis') from None
            if not isinstance(body, dict):
                raise ValueError('Review enthält keinen gültigen GhostWriter-Nachweis')
            self.cache[key] = (review, body)
        return self.cache[key]

    def graphql_original(self, response, review, key, node_id):
        if not isinstance(response, dict) or not isinstance(response.get('data'), dict):
            raise ValueError('Originalreview-Metadaten fehlen oder sind nicht lesbar')
        node = response['data'].get('node')
        if not isinstance(node, dict):
            raise ValueError('Originalreview nicht vorhanden')
        pull = node.get('pullRequest') if isinstance(node.get('pullRequest'), dict) else {}
        repository = pull.get('repository') if isinstance(pull.get('repository'), dict) else {}
        author = node.get('author') if isinstance(node.get('author'), dict) else {}
        edited = node.get('lastEditedAt')
        editor = node.get('editor')
        unchanged = 'lastEditedAt' in node and 'editor' in node and edited is None and editor is None
        if edited is not None and isinstance(editor, dict):
            try:
                edit_time = datetime.datetime.fromisoformat(edited.replace('Z', '+00:00'))
                submit_time = datetime.datetime.fromisoformat(review['submitted_at'].replace('Z', '+00:00'))
                # Eigene Entwurfskorrekturen vor dem ersten Absenden sind
                # zulässig. Nachträgliche oder fremde Bearbeitungen nicht.
                unchanged = (edit_time.tzinfo is not None and submit_time.tzinfo is not None
                             and edit_time <= submit_time
                             and editor.get('databaseId') == review['user']['id']
                             and editor.get('login') == review['user']['login'])
            except (ValueError, TypeError, AttributeError):
                unchanged = False
        if (response.get('errors') or node.get('id') != node_id
                or not unchanged
                or node.get('body') != review.get('body') or node.get('state') != review['state']
                or author.get('databaseId') != review['user']['id']
                or author.get('login') != review['user']['login']
                or (node.get('commit') or {}).get('oid') != review['commit_id']
                or pull.get('number') != key[0]
                or repository.get('databaseId') != self.info['id']
                or str(repository.get('nameWithOwner', '')).casefold() != self.repository.casefold()):
            raise ValueError('Review bearbeitet oder Herkunft nicht eindeutig verifiziert; neuen Review abgeben')

    def rest_original(self, review, key):
        """Ersatzprüfung ohne GraphQL (nur REST, #918).

        Die Herkunft (Repository, Pull Request, Verfasser, Commit) steckt schon in
        den REST-Daten des Reviews. Dazu muss der Review nach dem Absenden
        unverändert sein: updated_at ist vorhanden und nicht nach submitted_at.
        Fehlt updated_at oder ist es neuer, bleibt die Prüfung gesperrt.
        """
        updated = review.get('updated_at')
        if not isinstance(updated, str) or not updated:
            raise ValueError('GraphQL nicht erreichbar und REST-Review ohne Änderungszeit; Originalreview nicht verifizierbar')
        try:
            edit_time = datetime.datetime.fromisoformat(updated.replace('Z', '+00:00'))
            submit_time = datetime.datetime.fromisoformat(review['submitted_at'].replace('Z', '+00:00'))
            unchanged = (edit_time.tzinfo is not None and submit_time.tzinfo is not None
                         and edit_time <= submit_time)
        except (ValueError, TypeError, AttributeError):
            unchanged = False
        if not unchanged:
            raise ValueError('Review nach dem Absenden bearbeitet; neuen Review abgeben')

    # Team-Eintrag mit approve: true (#949, Rest aus #918). Der Eintrag zählt nur, wenn
    # die Änderung, die ihn gesetzt hat, nachweislich vom Repository-Eigentümer stammt.
    TEAM_HISTORY_LIMIT = 100

    @staticmethod
    def team_text(text, login):
        """True, wenn genau ein Team-Eintrag des Logins role: editor und approve: true trägt."""
        data = yaml.safe_load(text)
        entries = data.get('team') if isinstance(data, dict) else None
        if not isinstance(entries, list):
            return False
        mine = [e for e in entries if isinstance(e, dict) and str(e.get('github', '')).casefold() == login.casefold()]
        return len(mine) == 1 and mine[0].get('role') == 'editor' and mine[0].get('approve') is True

    def team_file(self, ref):
        data = self.api(self.root + '/contents/ghostwriter.yml?ref=' + quote(ref, safe='/'))
        if (not isinstance(data, dict) or data.get('encoding') != 'base64'
                or not isinstance(data.get('content'), str)):
            raise ValueError('ghostwriter.yml nicht lesbar')
        return base64.b64decode(data['content']).decode('utf-8')

    def owner_change(self, commit):
        """Änderung vom Eigentümer-Konto (GitHub-Konto des Commits, nicht Git-Autorname)
        oder über einen vom Eigentümer gemergten Pull Request."""
        if self.owner(commit.get('author')):
            return True
        pulls = self.api(self.root + '/commits/' + commit['sha'] + '/pulls')
        if not isinstance(pulls, list):
            raise ValueError('Pull Requests des Commits nicht lesbar')
        for item in pulls:
            number = item.get('number') if isinstance(item, dict) else None
            if type(number) is not int:
                continue
            pull = self.api(self.root + '/pulls/' + str(number))
            if (isinstance(pull, dict) and pull.get('merged_at')
                    and ((pull.get('base') or {}).get('repo') or {}).get('id') == self.info['id']
                    and self.owner(pull.get('merged_by'))):
                return True
        return False

    def team_grant(self, user, book_branch):
        """True: gültiger Team-Eintrag vom Eigentümer. False: kein Eintrag mit Freigaberecht.
        ValueError: Eintrag vorhanden, aber nicht vom Eigentümer oder Herkunft nicht prüfbar."""
        key = ('team', user['id'], book_branch)
        if key in self.cache:
            return self.cache[key]
        try:
            if not self.team_text(self.team_file(book_branch), user['login']):
                self.cache[key] = False
                return False
        except Exception:
            raise ValueError('Team-Liste des Buchs nicht abrufbar; Team-Eintrag zählt nicht') from None
        try:
            path = '&path=ghostwriter.yml&per_page=100&page=1'
            commits = self.api(self.root + '/commits?sha=' + quote(book_branch, safe='/') + path)
            if not isinstance(commits, list) or not commits:
                raise ValueError('kein Verlauf')
            setter = None
            for index, commit in enumerate(commits[:self.TEAM_HISTORY_LIMIT]):
                if not isinstance(commit, dict) or not re.fullmatch(r'[0-9a-f]{40}', str(commit.get('sha', ''))):
                    raise ValueError('Commit unlesbar')
                if self.team_text(self.team_file(commit['sha']), user['login']):
                    setter = commit
                    continue
                if index == 0:
                    raise ValueError('Spitze und Verlauf widersprechen sich')
                break
            else:
                # Auch der älteste gelesene Commit trägt den Eintrag: nur eindeutig, wenn
                # der Verlauf hier endet (Datei dort angelegt), sonst Herkunft unbekannt.
                if len(commits) >= self.TEAM_HISTORY_LIMIT:
                    raise ValueError('Verlauf zu lang')
            result = setter is not None and self.owner_change(setter)
        except Exception:
            raise ValueError('Herkunft des Team-Eintrags nicht prüfbar; Freigabe gesperrt') from None
        if not result:
            raise ValueError('Team-Eintrag nicht vom Eigentümer, zählt nicht')
        self.cache[key] = True
        return True

    def grant(self, user, delegation=None, book_branch=None):
        """Berechtigung samt Grundlage: owner, team oder delegation."""
        if not self.person(user):
            raise ValueError('Persönliches GitHub-Konto erforderlich; Bot oder unbekanntes Konto gesperrt')
        if self.owner(user):
            return {'login': user['login'], 'basis': 'owner'}
        if not isinstance(book_branch, str) or not book_branch:
            raise ValueError('Buchzuordnung der Bevollmächtigung fehlt')
        team_error = None
        try:
            if self.team_grant(user, book_branch):
                return {'login': user['login'], 'basis': 'team'}
        except ValueError as error:
            team_error = str(error)
        prefix = team_error + '; ' if team_error else ''
        if not delegation:
            raise ValueError(prefix + 'Konto ist nicht Eigentümer und es ist keine Bevollmächtigung hinterlegt')
        try:
            review, body = self.review(delegation)
            expected = {'ghostwriter_delegation': 1, 'repository_id': self.info['id'],
                        'delegate_id': user['id'], 'delegate_login': user['login'], 'book_branch': book_branch, 'permission': 'approve'}
            if json.dumps(body, sort_keys=True) != json.dumps(expected, sort_keys=True) or not self.owner(review['user']):
                raise ValueError('Keine ausdrückliche, gültige Freigabeberechtigung des Eigentümers')
        except ValueError as error:
            raise ValueError(prefix + str(error)) from None
        return {'login': user['login'], 'basis': 'delegation'}

    def authorize(self, user, delegation=None, book_branch=None):
        return self.grant(user, delegation, book_branch)['login']

    def confirmation(self, receipt, payload):
        review, body = self.review(receipt)
        if json.dumps(body, sort_keys=True) != json.dumps(payload, sort_keys=True):
            raise ValueError('Freigabenachweis passt nicht zu Buch, Inhalt oder Auflage')
        granted = self.grant(review['user'], receipt.get('delegation'), payload['book_branch'])
        login = granted['login']
        return {'by': login, 'basis': granted['basis'], 'user_id': review['user']['id'], 'commit': review['commit_id'],
                'pull_request': receipt['pull_request'], 'review_id': receipt['review_id']}
# END GENERATED REVIEW AUTHORITY

_WRITE_TOKEN = contextvars.ContextVar("ghostwriter_personal_write_token", default="")
_WRITE_USER = contextvars.ContextVar("ghostwriter_personal_write_user", default=None)

class Tools:
    class UserValves(BaseModel):
        GITHUB_TOKEN: str = Field(default="", description="Persönlicher GitHub-Token für Schreibvorgänge; gemeinsamer Werkzeug-Token erlaubt nur Lesen.")

    class Valves(BaseModel):
        GITHUB_TOKEN: str = Field(
            default="", description="Gemeinsamer Token nur zum Lesen; GitHub-Token; niemals als Tool-Argument übergeben.",
            json_schema_extra={"input": {"type": "password"}},
        )
        ALLOWED_REPOS: str = Field(default="", description="Erlaubte owner/repo, durch Komma getrennt. Leer sperrt alle Zugriffe.")
        START_REPO: str = Field(default="", description="Repository für read_start_md; bei genau einem erlaubten Repository optional.")
        START_BRANCH: str = Field(default="", description="Branch für den Einstieg; leer verwendet den tatsächlichen Standard-Branch.")
        INTERFACE_LANGUAGE: Literal["de", "en"] = Field(default="de", description="Sprache der fertigen Bibliotheksansicht.")
        START_STATE_DIR: str = Field(default="/app/backend/data/ghostwriter", description="Persistenter Startzustand je Benutzer und Chat im Open-WebUI-Datenvolume.")
        START_VARIANT: Literal["openwebui", "standard"] = Field(default="openwebui", description="openwebui: zuerst den kurzen Open-WebUI-Einstieg docs/start/einstieg-openwebui.md laden, sonst START.md; standard: immer START.md.")
        MAX_START_BYTES: int = Field(default=16384, ge=1024, le=65536, description="Maximale Größe des kurzen Instanz-Einstiegs. Vollständige START.md vorher per GhostWriter-Update kürzen lassen.")
        DEBUG: bool = Field(default=False, description="HTTP-Status, Dauer und Request-ID ausgeben; keine Header oder Dateiinhalte.")
        TIMEOUT: int = Field(default=30, ge=5, le=120)
        MAX_FILE_BYTES: int = Field(default=1000000, ge=1024, le=1000000)
        ALLOW_WORKFLOW_DISPATCH: bool = Field(default=False, description="Start von GitHub Actions erlauben.")

    def __init__(self):
        self.valves = self.Valves()

    # Darstellungen der fertigen Ansichten (#282): einfach, übersichtlich (Standard),
    # erweitert und „Nur Text“. Alle sind Markdown; Open WebUI hat keine Widgets.
    DISPLAYS = ("simple", "organized", "extended", "text")

    def _display(self, display):
        value = (display or "organized").strip().casefold() if isinstance(display, str) else display
        if value not in self.DISPLAYS:
            raise ValueError("Unbekannte Darstellung; erlaubt sind simple, organized, extended und text.")
        return value

    @staticmethod
    def _bar(done, total, english):
        """Zehn Segmente; voll nur bei vollständiger Freigabe, leer nur ohne Freigabe."""
        filled = round(10 * done / total) if total else 0
        if total and 0 < done < total:
            filled = min(max(filled, 1), 9)
        label = (f"{done} of {total} sections finalized" if english else
                 f"{done} von {total} Abschnitten abgeschlossen")
        return "▰" * filled + "▱" * (10 - filled) + " " + label

    def _repo(self, repo):
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError("repo muss owner/repo sein, keine URL.")
        allowed = {v.strip().lower() for v in self.valves.ALLOWED_REPOS.split(",") if v.strip()}
        if repo.lower() not in allowed:
            raise ValueError("Repository ist nicht im Valve ALLOWED_REPOS freigegeben.")
        return "/repos/" + repo

    def _instance_repo(self):
        if not self.valves.GITHUB_TOKEN:
            raise ValueError("GITHUB_TOKEN im Valve fehlt.")
        allowed = {v.strip() for v in self.valves.ALLOWED_REPOS.split(",") if v.strip()}
        repo = self.valves.START_REPO.strip()
        if not repo and len(allowed) == 1:
            repo = next(iter(allowed))
        if not repo:
            raise ValueError("START_REPO im Valve festlegen; mehrere oder keine Repositorys freigegeben.")
        self._repo(repo)
        return repo

    def _library_view(self, trace, repo, default_branch=None, display="organized"):
        """Liest bei jedem Aufruf neu; Buchdaten werden nie im Startzustand gespeichert."""
        display = self._display(display)
        branch = default_branch or self._http(trace, "GET", self._repo(repo))["default_branch"]
        data = self._read_utf8(trace, repo, "library.json", branch)
        library = json.loads(data["content"])
        if not isinstance(library, dict) or not isinstance(library.get("books"), list):
            raise ValueError("library.json enthält keine gültige Bücherliste; Bibliothek nicht angezeigt.")
        english = self.valves.INTERFACE_LANGUAGE == "en"
        def cell(value):
            text = str(value).replace("\r", " ").replace("\n", " ").replace("\\", "\\\\")
            return re.sub(r"([|\[\]*_`<>])", r"\\\1", text)
        def count(book, key):
            value = book.get(key)
            if value is None:
                return "–"
            if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                raise ValueError(f"library.json: ungültiger Wert für {key}; Bibliothek nicht angezeigt.")
            return str(value)
        def cost(book):
            value = book.get("cost")
            text = value.get("text") if isinstance(value, dict) else None
            return cell(text) if isinstance(text, str) and text.strip() else "–"
        books, rows, branches = [], [], set()
        approved_sum = total_sum = 0
        complete_counts = True
        for number, book in enumerate(library["books"], 1):
            if not isinstance(book, dict) or not isinstance(book.get("branch"), str) or not book["branch"].strip():
                raise ValueError("library.json: Buch ohne gültigen Branch; Bibliothek nicht angezeigt.")
            if book["branch"] in branches:
                raise ValueError("library.json: Buchbranch mehrfach vorhanden; Bibliothek nicht angezeigt.")
            branches.add(book["branch"])
            if any(book.get(key) is not None and not isinstance(book[key], str) for key in ("title", "title_short")):
                raise ValueError("library.json: ungültiger Buchtitel; Bibliothek nicht angezeigt.")
            title = book.get("title") or book.get("title_short") or ("Untitled book" if english else "Unbenanntes Buch")
            state = {"ready": "set up" if english else "eingerichtet",
                     "setup": "in setup" if english else "im Aufbau"}.get(book.get("status"), "unknown" if english else "unbekannt")
            pending = count(book, "pending")
            if pending != "–" and int(pending):
                state += (f" · {pending} pending change" + ("s" if int(pending) != 1 else "")) if english else f" · {pending} offene Änderung" + ("en" if int(pending) != 1 else "")
            approved, sections = count(book, "sections_approved"), count(book, "sections_total")
            if display == "simple":
                rows.append(f"{number}. {cell(title)} · {state}")
            elif display == "extended":
                share = f"{approved}/{sections}" if "–" not in (approved, sections) else "–"
                if share == "–":
                    complete_counts = False
                else:
                    approved_sum, total_sum = approved_sum + int(approved), total_sum + int(sections)
                rows.append(f"| {number} | {cell(title)} | `{cell(book['branch'])}` | {count(book, 'chapters_total')} | "
                            f"{sections} | {share} | {cost(book)} | {state} |")
            else:
                rows.append(f"| {number} | {cell(title)} | {count(book, 'chapters_total')} | {sections} | {state} |")
            books.append({"number": number, "title": title, "branch": book["branch"]})
        icon = "" if display == "text" else "📚 "
        lines = ["### " + icon + ("Library" if english else "Bibliothek"), ""]
        if display != "simple":
            lines += [cell(repo), ""]
        hint = "Enter a number to open a book, or `New book`." if english else "Zum Öffnen die Nummer nennen oder `Neues Buch` wählen."
        if rows and display == "simple":
            lines += [*rows, "", hint]
        elif rows and display == "extended":
            if complete_counts:
                lines += [self._bar(approved_sum, total_sum, english), ""]
            else:
                lines += ["Finalized counts are incomplete in library.json; no total shown." if english else
                          "Abschlusszahlen in library.json unvollständig; keine Summe angezeigt.", ""]
            lines += ["| No. | Book | Branch | Chapters | Sections | Finalized | Cost | Status |" if english else
                      "| Nr. | Buch | Branch | Kapitel | Abschnitte | Abgeschlossen | Kosten | Stand |",
                      "|---|---|---|---|---|---|---|---|", *rows, "",
                      ("Source: `library.json` on `" if english else "Quelle: `library.json` auf `") + branch + "` · `" + data["sha"][:7] + "`",
                      "", hint]
        elif rows:
            lines += ["| No. | Book | Chapters | Sections | Status |" if english else "| Nr. | Buch | Kapitel | Abschnitte | Stand |",
                      "|---|---|---|---|---|", *rows, "", hint]
        else:
            lines.append("No books yet. Choose `New book`." if english else "Noch keine Bücher. Wähle `Neues Buch`.")
        return {"repo": repo, "branch": branch, "path": "library.json", "sha": data["sha"], "display": display,
                "books": books, "view": "\n".join(lines), "source_kind": "library_index",
                "message": "Die fertige Ansicht aus view unverändert anzeigen. Bücher und Zahlen nicht selbst erfinden. Angaben stammen aus der gelesenen Bibliotheksdatei."}

    def _navigation_scope(self, repo, chat, user, metadata, tool_id):
        metadata = metadata or {}
        chat = chat or metadata.get("chat_id")
        user = (user or {}).get("id") or metadata.get("user_id")
        if not isinstance(chat, str) or not chat or not isinstance(user, str) or not user:
            return None
        return json.dumps([repo.lower(), chat, user, tool_id or "ghostwriter-github"])

    def _navigation_view(self, result, payload, scope):
        if scope is None:
            return result
        encoded = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
        signature = hmac.new(self.valves.GITHUB_TOKEN.encode(), (scope + "\n" + encoded).encode(), hashlib.sha256).hexdigest()
        receipt = encoded + "." + signature
        return {**result, "navigation_receipt": receipt,
                "view": result["view"] + "\n\n<!-- ghostwriter-nav:" + receipt + " -->"}

    def _navigation_data(self, receipt, scope):
        if not scope or not isinstance(receipt, str) or len(receipt) > 100000:
            raise ValueError("Auswahl fehlt oder ist veraltet. Bitte Bibliothek erneut öffnen.")
        try:
            encoded, signature = receipt.rsplit(".", 1)
            expected = hmac.new(self.valves.GITHUB_TOKEN.encode(), (scope + "\n" + encoded).encode(), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected, signature):
                raise ValueError()
            data = json.loads(base64.b64decode(encoded + "=" * (-len(encoded) % 4), altchars=b"-_", validate=True))
            if not isinstance(data, dict) or data.get("kind") not in ("library", "book"):
                raise ValueError()
            return data
        except (ValueError, UnicodeError, TypeError):
            raise ValueError("Auswahl gehört nicht zu dieser Sitzung oder wurde verändert. Bitte Bibliothek erneut öffnen.") from None

    def _signed_library(self, result, scope):
        return self._navigation_view(result, {"kind": "library", "branches": [b["branch"] for b in result["books"]],
                                               "sha": result["sha"]}, scope)

    async def show_library(self, display: str = "organized", __chat_id__: Optional[str] = None,
                           __user__: Optional[dict] = None, __metadata__: Optional[dict] = None,
                           __id__: Optional[str] = None) -> str:
        """Zeigt die echte Bibliothek für START_REPO. Bei „Bibliothek“, „Library“ oder „Home“ aufrufen.
        Liest library.json jedes Mal frisch vom tatsächlichen Standard-Branch, unabhängig von START_BRANCH.
        display: simple, organized (Standard), extended oder text.
        Die fertige Markdown-Ansicht aus view unverändert anzeigen; books ordnet Nummern zu Branches zu.
        Bei einem Fehler keine leere Liste, Nullwerte oder Beispieldaten erfinden.
        """
        def op(trace):
            repo = self._instance_repo()
            scope = self._navigation_scope(repo, __chat_id__, __user__, __metadata__, __id__)
            return self._signed_library(self._library_view(trace, repo, display=display), scope)
        return await self._run(op)

    def _book_index(self, trace, repo, head):
        """Übersichtsdatei am selben Lesestand; fehlt oder ungültig → None (nichts schätzen)."""
        data = self._read_utf8(trace, repo, "ghostwriter-index.json", head, missing_ok=True)
        if data is None:
            return None
        try:
            index = json.loads(data["content"])
        except ValueError:
            return None
        if not isinstance(index, dict) or not isinstance(index.get("chapters"), list):
            return None
        chapters, sections = {}, {}
        for ch in index["chapters"]:
            if isinstance(ch, dict) and isinstance(ch.get("id"), str):
                chapters[ch["id"]] = ch
                for s in ch.get("sections") or []:
                    if isinstance(s, dict) and isinstance(s.get("id"), str):
                        sections[s["id"]] = s
        return {"project": index.get("project") if isinstance(index.get("project"), dict) else {},
                "workflow": index.get("workflow") if isinstance(index.get("workflow"), dict) else {},
                "chapters": chapters, "sections": sections}

    def _book_view(self, trace, repo, book_branch, chapter=0, section=0, expected_head=None, display="organized"):
        display = self._display(display)
        root = self._repo(repo)
        library = self._library_view(trace, repo)
        if not any(book["branch"] == book_branch for book in library["books"]):
            raise ValueError("Das ausgewählte Buch ist nicht mehr in der Bibliothek. Bitte Bibliothek neu öffnen.")
        branches = {b["name"]: b["commit"]["sha"] for b in self._pages(trace, root + "/branches")}
        if book_branch not in branches:
            raise ValueError("Buchbranch nicht gefunden. Bitte Bibliothek neu öffnen.")
        work = "ghostwriter/" + book_branch
        pulls = [p for p in self._pages(trace, root + "/pulls", {"state": "open"})
                 if p["base"]["ref"] == book_branch and p["head"]["ref"] == work
                 and (p["head"].get("repo") or {}).get("full_name", "").lower() == repo.lower()]
        if len(pulls) > 1:
            raise ValueError("Mehrere passende Arbeits-PRs. Buchzuordnung muss zuerst geklärt werden.")
        reading = work if pulls else book_branch
        if reading not in branches:
            raise ValueError("Arbeitsbranch des offenen PR fehlt. Buch nicht geöffnet.")
        head = branches[reading]
        if not re.fullmatch(r"[0-9a-fA-F]{40}", head) or (pulls and pulls[0]["head"]["sha"] != head):
            raise ValueError("Buchstand hat sich während des Lesens geändert. Bitte erneut öffnen.")
        cfg = yaml.safe_load(self._read_utf8(trace, repo, "ghostwriter.yml", head)["content"])
        if not isinstance(cfg, dict) or not isinstance(cfg.get("project"), dict) or not isinstance(cfg.get("structure"), dict):
            raise ValueError("Ungültige Projektdatei; keine Buchübersicht erzeugt.")
        chapters = cfg["structure"].get("chapters")
        if not isinstance(chapters, list) or any(not isinstance(c, dict) or not isinstance(c.get("sections"), list) for c in chapters):
            raise ValueError("Ungültige Kapitelstruktur; keine Buchübersicht erzeugt.")
        changed = bool(expected_head and expected_head != head)
        if changed:
            chapter, section = 0, 0  # Keine Auswahl aus einer inzwischen umgeordneten Struktur erraten.
        english = self.valves.INTERFACE_LANGUAGE == "en"
        simple, extended = display == "simple", display == "extended"
        index = self._book_index(trace, repo, head) if extended else None
        def text(value):
            if not isinstance(value, str):
                raise ValueError("Ungültiger Titel in der Projektdatei.")
            return re.sub(r"([|\[\]*_`<>])", r"\\\1", value.replace("\\", "\\\\").replace("\n", " ").replace("\r", " "))
        def status(value):
            labels = {"planned": ("geplant", "planned"), "in_progress": ("in Arbeit", "in progress"),
                      "ready_for_assembly": ("bereit zum Zusammenführen", "ready for assembly"),
                      "assembly": ("Zusammenführung", "assembly"), "review": ("Prüfung", "review"),
                      "ready_for_approval": ("bereit zum Abschluss", "ready to finalize"),
                      "approved": ("abgeschlossen", "finalized"), "writing": ("Entwurf", "draft"),
                      "research": ("Recherche", "research"), "revision": ("Überarbeitung", "revision"),
                      "brainstorming": ("Ideensammlung", "brainstorming"), "ready_to_write": ("bereit zum Schreiben", "ready to write"),
                      "fact_check": ("Faktenprüfung", "fact check")}
            if not isinstance(value, str):
                return "unbekannt" if not english else "unknown"
            return text(labels.get(value, (value, value))[int(english)])
        def entry_cost(entry):
            value = (entry or {}).get("cost")
            label = value.get("text") if isinstance(value, dict) else None
            return text(label) if isinstance(label, str) and label.strip() else "–"
        def markers(entry):
            values = (entry or {}).get("markers")
            if not isinstance(values, dict):
                return "–"
            total = sum(v for v in values.values() if isinstance(v, int) and not isinstance(v, bool) and v > 0)
            return str(total)
        def yes(value):
            return ("yes" if english else "ja") if value is True else ("no" if english else "nein") if value is False else "–"
        def approvals(meta):
            given = meta.get("approvals") if isinstance(meta.get("approvals"), dict) else {}
            # #292: Schreiben erlauben / Abschnitt abschließen statt zweier „Freigaben“
            return (("Writing allowed " if english else "Schreiben erlaubt ") + yes(given.get("writing")) + " · " +
                    ("Finalized " if english else "Abgeschlossen ") + yes(given.get("section")))
        def words(body):
            return len(re.findall(r"\w+", re.sub(r"(?m)^#+\s.*$", "", body)))
        missing_index = ("No overview file (`ghostwriter-index.json`) at this reading state; approvals, costs and markers are not estimated."
                         if english else
                         "Keine Übersichtsdatei (`ghostwriter-index.json`) am Lesestand; Freigaben, Kosten und Marker werden nicht geschätzt.")
        title = text(cfg["project"].get("title") or cfg["project"].get("working_title") or book_branch)
        context = {"repo": repo, "book_branch": book_branch, "reading_branch": reading, "sha": head, "display": display,
                   "book_title": cfg["project"].get("title") or cfg["project"].get("working_title"),
                   "book_language": cfg["project"].get("language"), "level": "book",
                   "chapters": [{"number": i, "id": c.get("id"), "title": c.get("title"), "status": c.get("status")}
                                for i, c in enumerate(chapters, 1)]}
        lines = ["### " + ("" if display == "text" else "📖 ") + title, ""]
        if not simple:
            lines += [text(repo), ""]
        lines += [("Reading branch: " if english else "Lesestand: ") + "`" + reading + "` · `" + head[:7] + "`"]
        if pulls:
            lines += [("Pending changes · PR #" if english else "Noch nicht übernommene Änderungen · PR #") + str(pulls[0]["number"])]
        if changed:
            lines += ["", "The book changed. Choose again from the updated overview." if english else
                      "Der Buchstand wurde inzwischen geändert. Bitte aus der aktualisierten Übersicht erneut wählen."]
        if chapter == 0:
            if not simple:
                lines += ["", ("Author: " if english else "Autor: ") + text(cfg["project"].get("author") or "–")]
            if extended:
                if index is None:
                    lines += ["", missing_index]
                else:
                    found = [index["chapters"].get(c.get("id")) for c in chapters]
                    if chapters and all(isinstance(c, dict) for c in found) and all(
                            isinstance(c.get(k), int) for c in found for k in ("sections_approved", "sections_total")):
                        lines += ["", self._bar(sum(c["sections_approved"] for c in found),
                                                sum(c["sections_total"] for c in found), english)]
                    else:
                        lines += ["", "Overview file does not match the chapter structure; no total shown." if english else
                                  "Übersichtsdatei passt nicht zur Kapitelstruktur; keine Summe angezeigt."]
                    lines += [("Cost: " if english else "Kosten: ") + entry_cost(index["project"])]
                    edition = index["project"].get("current_edition")
                    if isinstance(edition, int) and not isinstance(edition, bool) and edition > 0:
                        lines += [("Edition: " if english else "Auflage: ") + str(edition)]
                    current = index["sections"].get(index["workflow"].get("current_section_id"))
                    if current and isinstance(current.get("title"), str):
                        lines += [("Current section: " if english else "Aktueller Abschnitt: ") +
                                  text(str(current.get("number") or "")) + " " + text(current["title"])]
            lines += [""]
            if simple:
                for number, ch in enumerate(chapters, 1):
                    lines.append(f"{number}. {text(ch.get('title') or '–')} · {status(ch.get('status'))}")
            elif extended:
                lines += ["| No. | Chapter | Sections | Finalized | Markers | Cost | Status |" if english else
                          "| Nr. | Kapitel | Abschnitte | Abgeschlossen | Marker | Kosten | Stand |", "|---|---|---|---|---|---|---|"]
                for number, ch in enumerate(chapters, 1):
                    entry = (index or {}).get("chapters", {}).get(ch.get("id"))
                    share = (f"{entry['sections_approved']}/{entry['sections_total']}"
                             if isinstance(entry, dict) and isinstance(entry.get("sections_approved"), int)
                             and isinstance(entry.get("sections_total"), int) else "–")
                    lines.append(f"| {number} | {text(ch.get('title') or '–')} | {len(ch['sections'])} | {share} | "
                                 f"{markers(entry)} | {entry_cost(entry)} | {status(ch.get('status'))} |")
            else:
                lines += ["| No. | Chapter | Sections | Status |" if english else "| Nr. | Kapitel | Abschnitte | Stand |", "|---|---|---|---|"]
                for number, ch in enumerate(chapters, 1):
                    lines.append(f"| {number} | {text(ch.get('title') or '–')} | {len(ch['sections'])} | {status(ch.get('status'))} |")
            if not chapters:
                lines.append("No chapters yet." if english else "Noch keine Kapitel angelegt.")
            if chapters:
                lines += ["", "`Chapter N` or a number · `Library`" if english else "`Kapitel N` oder Nummer · `Bibliothek`"]
            else:
                lines += ["", "`Library`" if english else "`Bibliothek`"]
        else:
            if chapter < 1 or chapter > len(chapters):
                raise ValueError("Diese Kapitelnummer gibt es im aktuellen Buch nicht.")
            ch = chapters[chapter - 1]
            context.update(level="chapter", chapter=context["chapters"][chapter - 1], sections=[])
            lines += ["", f"#### {chapter}. {text(ch.get('title') or '–')}", ""]
            def section_data(s):
                path = s.get("path")
                folder = ch.get("path")
                if not isinstance(path, str) or not isinstance(folder, str) or not path.startswith(folder.rstrip("/") + "/sections/"):
                    raise ValueError("Ungültiger Abschnittspfad; Abschnitt nicht gelesen.")
                raw = self._read_utf8(trace, repo, path, head)["content"]
                match = re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|$)", raw, re.S)
                if not match:
                    raise ValueError("Abschnitt ohne gültige Metadaten.")
                metadata = yaml.safe_load(match[1])
                if not isinstance(metadata, dict):
                    raise ValueError("Abschnitt mit ungültigen Metadaten.")
                return metadata, raw[match.end():].strip()
            if section == 0:
                rows, approved = [], 0
                for number, s in enumerate(ch["sections"], 1):
                    meta, body = section_data(s)
                    approved += meta.get("status") == "approved"
                    context["sections"].append({"number": f"{chapter}.{number}", "id": s.get("id"),
                                                "title": s.get("title"), "status": meta.get("status")})
                    if simple:
                        rows.append(f"{chapter}.{number} {text(s.get('title') or '–')} · {status(meta.get('status'))}")
                    elif extended:
                        entry = (index or {}).get("sections", {}).get(s.get("id"))
                        rows.append(f"| {chapter}.{number} | {text(s.get('title') or '–')} | {status(meta.get('status'))} | "
                                    f"{approvals(meta)} | {text(str(meta.get('fact_check') or '–'))} | {words(body)} | "
                                    f"{markers(entry)} | {entry_cost(entry)} |")
                    else:
                        rows.append(f"| {chapter}.{number} | {text(s.get('title') or '–')} | {status(meta.get('status'))} |")
                if extended:
                    # Freigabebalken aus den gerade gelesenen Abschnittsdateien, nicht aus der Übersichtsdatei.
                    lines += [self._bar(approved, len(ch["sections"]), english), ""]
                    if index is None:
                        lines += [missing_index, ""]
                    lines += ["| No. | Section | Status | Writing/finalized | Fact check | Words | Markers | Cost |" if english else
                              "| Nr. | Abschnitt | Stand | Schreiben/Abschluss | Faktenprüfung | Wörter | Marker | Kosten |",
                              "|---|---|---|---|---|---|---|---|"]
                elif not simple:
                    lines += ["| No. | Section | Status |" if english else "| Nr. | Abschnitt | Stand |", "|---|---|---|"]
                lines += rows
                if ch["sections"]:
                    lines += ["", f"`Section {chapter}.N` or a number · `Overview` · `Library`" if english else
                              f"`Abschnitt {chapter}.N` oder Nummer · `Übersicht` · `Bibliothek`"]
                else:
                    lines += ["", "No sections yet. `Overview` · `Library`" if english else
                              "Noch keine Abschnitte. `Übersicht` · `Bibliothek`"]
            else:
                if section < 1 or section > len(ch["sections"]):
                    raise ValueError("Diese Abschnittsnummer gibt es im aktuellen Kapitel nicht.")
                s = ch["sections"][section - 1]
                meta, body = section_data(s)
                context.update(level="section", section={"number": f"{chapter}.{section}", "id": s.get("id"),
                               "title": s.get("title"), "status": meta.get("status")})
                lines += [f"##### {chapter}.{section} {text(s.get('title') or '–')}", "", status(meta.get("status"))]
                if extended:
                    entry = (index or {}).get("sections", {}).get(s.get("id"))
                    known = {"id", "number", "title", "status", "fact_check", "approvals", "characters"}
                    lines += ["", "| " + ("Field" if english else "Angabe") + " | " + ("Value" if english else "Wert") + " |", "|---|---|",
                              f"| ID | `{text(str(s.get('id') or '–'))}` |",
                              f"| {'File' if english else 'Datei'} | `{text(s['path'])}` |",
                              f"| {'Words' if english else 'Wörter'} | {words(body)} |",
                              f"| {'Writing/finalized' if english else 'Schreiben/Abschluss'} | {approvals(meta)} |",
                              f"| {'Fact check' if english else 'Faktenprüfung'} | {text(str(meta.get('fact_check') or '–'))} |"]
                    characters = meta.get("characters")
                    if isinstance(characters, list) and characters:
                        lines.append(f"| {'Characters' if english else 'Figuren'} | " +
                                     ", ".join(text(str(c)) for c in characters[:20]) + " |")
                    for key in sorted(k for k in meta if isinstance(k, str) and k not in known):
                        value = meta[key]
                        # Nur einfache Werte (auch YAML-Datumsangaben); Listen und Objekte bleiben intern.
                        if isinstance(value, (str, int, float, bool)) or hasattr(value, "isoformat"):
                            lines.append(f"| {text(key)} | {text(str(value))[:120]} |")
                    if entry is not None:
                        lines += [f"| {'Markers' if english else 'Marker'} | {markers(entry)} |",
                                  f"| {'Cost' if english else 'Kosten'} | {entry_cost(entry)} |"]
                    else:
                        lines += ["", missing_index]
                lines += ["", body,
                          "", f"`Chapter {chapter}` · `Overview` · `Library`" if english else f"`Kapitel {chapter}` · `Übersicht` · `Bibliothek`"]
        return {"repo": repo, "book_branch": book_branch, "branch": reading, "sha": head, "chapter": chapter, "section": section,
                "changed": changed, "display": display, "view": "\n".join(lines), "conversation_context": context}

    async def open_book(self, selection: str, receipt: str, display: str = "organized", __chat_id__: Optional[str] = None,
                        __user__: Optional[dict] = None, __metadata__: Optional[dict] = None,
                        __id__: Optional[str] = None) -> str:
        """Öffnet eine Nummer aus der angezeigten Bibliothek oder eine Buch-/Kapitel-/Abschnittsansicht.
        selection ist der unveränderte Navigationsbefehl, receipt die zugehörige Navigationsquittung.
        display: simple, organized (Standard), extended oder text. Nur lesend. Kein Schreiben, keine Freigabe. Veränderte Strukturen werden nicht still umgedeutet.
        """
        def op(trace):
            repo = self._instance_repo()
            scope = self._navigation_scope(repo, __chat_id__, __user__, __metadata__, __id__)
            context = self._navigation_data(receipt, scope)
            command = selection.strip().casefold()
            number = re.fullmatch(r"(?:(?:buch|book)\s*)?([1-9][0-9]*)", command)
            ch = re.fullmatch(r"(?:kapitel|chapter)\s*([1-9][0-9]*)", command)
            sec = re.fullmatch(r"(?:(?:abschnitt|section)\s*)?([1-9][0-9]*)\.([1-9][0-9]*)", command)
            chapter = section = 0
            if context["kind"] == "library":
                if not number or int(number[1]) > len(context.get("branches", [])):
                    raise ValueError("Bitte eine Buchnummer aus der angezeigten Bibliothek wählen.")
                book = context["branches"][int(number[1]) - 1]
            else:
                book = context["book_branch"]
                if ch:
                    chapter = int(ch[1])
                elif sec:
                    chapter, section = int(sec[1]), int(sec[2])
                elif number and not command.startswith(("buch", "book")):
                    if context.get("chapter"):
                        chapter, section = context["chapter"], int(number[1])
                    else:
                        chapter = int(number[1])
                elif command not in ("übersicht", "overview"):
                    raise ValueError("Unbekannte Navigation; bitte Bibliothek, Übersicht, Kapitel oder Abschnitt wählen.")
            result = self._book_view(trace, repo, book, chapter, section,
                                     context.get("sha") if context["kind"] == "book" and command not in ("übersicht", "overview") else None,
                                     display=display)
            return self._navigation_view(result, {"kind": "book", "book_branch": book, "sha": result["sha"],
                                                  "chapter": result["chapter"], "section": result["section"]}, scope)
        return await self._run(op)

    async def get_current_context(self, receipt: str, display: str = "organized", __chat_id__: Optional[str] = None,
                                  __user__: Optional[dict] = None, __metadata__: Optional[dict] = None,
                                  __id__: Optional[str] = None) -> str:
        """Liest den ausgewählten Gesprächskontext frisch. Keine Statusänderung oder Freigabe.
        receipt stammt aus der zuletzt angezeigten Ansicht. Bei geändertem Lesestand erneut wählen.
        display: simple, organized (Standard), extended oder text; zeigt dieselbe Auswahl in dieser Darstellung.
        """
        def op(trace):
            repo = self._instance_repo()
            scope = self._navigation_scope(repo, __chat_id__, __user__, __metadata__, __id__)
            selected = self._navigation_data(receipt, scope)
            if selected["kind"] == "library":
                result = self._library_view(trace, repo, display=display)
                result["changed"] = (selected.get("sha") != result["sha"] or
                                     selected.get("branches") != [b["branch"] for b in result["books"]])
                result["conversation_context"] = {"level": "library", "repo": repo, "books": result["books"]}
                return self._signed_library(result, scope)
            result = self._book_view(trace, repo, selected["book_branch"], selected.get("chapter", 0),
                                     selected.get("section", 0), expected_head=selected.get("sha"), display=display)
            workflow = yaml.safe_load(self._read_utf8(trace, repo, "workflow.yml", result["sha"])["content"])
            rules = {}
            if not isinstance(workflow, dict):
                raise ValueError("Ungültige Ablaufregeln; Gesprächskontext nicht geladen.")
            for entity in ("chapter", "section"):
                definition = (workflow.get("entities") or {}).get(entity, {})
                flow = workflow.get(entity + "_workflow", {})
                statuses = definition.get("statuses")
                transitions = flow.get("transitions")
                if (not isinstance(statuses, list) or not statuses or not all(isinstance(v, str) for v in statuses)
                        or not isinstance(transitions, list) or not all(isinstance(t, dict) for t in transitions)):
                    raise ValueError("Unvollständige Statusregeln; Gesprächskontext nicht geladen.")
                rules[entity] = {"statuses": statuses, "transitions": transitions, "invariants": flow.get("invariants", [])}
            result["conversation_context"]["status_rules"] = rules
            return self._navigation_view(result, {"kind": "book", "book_branch": result["book_branch"],
                          "sha": result["sha"], "chapter": result["chapter"], "section": result["section"]}, scope)
        return await self._run(op)

    def _path(self, path):
        if not path or path.startswith("/") or any(p in ("", ".", "..") for p in path.split("/")):
            raise ValueError("Ungültiger relativer Dateipfad.")
        # Keine Secret-Dateien über dieses Werkzeug lesen oder schreiben.
        if any(p.lower() in (".env", ".aws", ".ssh") or p.lower().startswith(".env.") for p in path.split("/")):
            raise ValueError("Secret-Pfad gesperrt.")
        return quote(path, safe="/")

    def _http(self, trace, method, path, params=None, data=None, expected=(200,)):
        token = _WRITE_TOKEN.get() or self.valves.GITHUB_TOKEN
        if not token:
            raise ValueError("GITHUB_TOKEN im Valve fehlt.")
        if method != "GET":
            encoded = json.dumps(data, ensure_ascii=False)
            if any(secret and secret in encoded for secret in (self.valves.GITHUB_TOKEN, _WRITE_TOKEN.get())):
                raise ValueError("Zugangsdaten dürfen nicht an GitHub-Inhalte übertragen werden.")
        start = time.monotonic()
        try:
            r = requests.request(
                method, "https://api.github.com" + path,
                headers={"Authorization": "Bearer " + token,
                         "Accept": "application/vnd.github+json"},
                params=params, json=data, timeout=self.valves.TIMEOUT,
                allow_redirects=False,
            )
        except requests.RequestException:
            # Exception-Texte können URL/Proxy-Zugangsdaten enthalten.
            raise ValueError("Netzwerkfehler oder Timeout. Bei Schreibzugriff vor Wiederholung den aktuellen Stand prüfen.") from None
        if self.valves.DEBUG:
            trace.append({"method": method, "endpoint": path,
                          "status": r.status_code, "ms": round((time.monotonic()-start)*1000),
                          "request_id": r.headers.get("X-GitHub-Request-Id"),
                          "rate_remaining": r.headers.get("X-RateLimit-Remaining")})
        if r.status_code not in expected:
            hints = {401: "Token ungültig", 403: "Rechte, Rate-Limit oder Branch-Schutz prüfen",
                     404: "Nicht gefunden oder kein Zugriff", 409: "Konflikt: aktuellen Stand neu lesen",
                     422: "Ungültige Eingabe oder Branch inzwischen geändert"}
            raise ValueError(f"GitHub HTTP {r.status_code}: {hints.get(r.status_code, 'Anfrage fehlgeschlagen')}")
        return r.json() if r.content else {}

    def _pages(self, trace, path, params=None):
        result = []
        for page in range(1, 1001):
            items = self._http(trace, "GET", path, {**(params or {}), "per_page": 100, "page": page})
            if not isinstance(items, list):
                raise ValueError("Unerwartete Listen-Antwort.")
            result.extend(items)
            if len(items) < 100:
                return result
        raise ValueError("Liste zu groß; Ergebnis wäre unvollständig.")

    async def _run(self, operation):
        trace = []
        try:
            result = await asyncio.to_thread(operation, trace)
            payload = {"ok": True, "result": result}
        except (ValueError, KeyError, TypeError, AttributeError, UnicodeError, yaml.YAMLError) as exc:
            payload = {"ok": False, "error": str(exc)}
        if self.valves.DEBUG:
            payload["debug"] = trace
        # Zusätzliche Absicherung, falls ein Token versehentlich in Eingaben stand.
        output = json.dumps(payload, ensure_ascii=False)
        if self.valves.GITHUB_TOKEN:
            output = output.replace(self.valves.GITHUB_TOKEN, "[TOKEN ENTFERNT]")
        if _WRITE_TOKEN.get():
            output = output.replace(_WRITE_TOKEN.get(), "[TOKEN ENTFERNT]")
        return output

    async def _write_run(self, repo, operation, user):
        """Persönliches Token aus Open WebUI, niemals aus Modellargumenten."""
        valves = (user or {}).get("valves")
        token = valves.get("GITHUB_TOKEN", "") if isinstance(valves, dict) else getattr(valves, "GITHUB_TOKEN", "")
        if not isinstance(token, str) or not token.strip():
            return json.dumps({"ok": False, "error": "Schreiben gesperrt: persönlichen GitHub-Token in den Benutzereinstellungen hinterlegen."}, ensure_ascii=False)
        token = token.strip()
        shared = self.valves.GITHUB_TOKEN.strip()
        if shared and hmac.compare_digest(token.encode('utf-8'), shared.encode('utf-8')):
            return json.dumps({"ok": False, "error": "Schreiben gesperrt: gemeinsamer Werkzeug-Token ist kein persönlicher Schreibzugang."}, ensure_ascii=False)
        token_context = _WRITE_TOKEN.set(token)
        user_context = _WRITE_USER.set(None)
        try:
            def checked(trace):
                self._repo(repo)
                principal = self._http(trace, "GET", "/user")
                if not ReviewAuthority.person(principal):
                    raise ValueError("Schreiben gesperrt: persönliches GitHub-Konto nicht verifiziert.")
                _WRITE_USER.set(principal)
                return operation(trace)
            return await self._run(checked)
        finally:
            _WRITE_USER.reset(user_context)
            _WRITE_TOKEN.reset(token_context)

    @staticmethod
    def _privileged_state(path, text):
        text = (text or "").replace("\r\n", "\n").replace("\r", "\n")
        if path == "approvals.yml":
            return yaml.safe_load(text) or {}
        if path == "ghostwriter.yml":
            data = yaml.safe_load(text) or {}
            return {"edition": (data.get("project") or {}).get("current_edition"),
                    "rules": data.get("rules"), "policy": data.get("ai_settings"),
                    "workflow": {k: v for k, v in (data.get("workflow") or {}).items() if k.startswith("require_")},
                    "chapters": sorted(c.get("id", "") for c in (data.get("structure") or {}).get("chapters", []) if c.get("status") == "approved")}
        if path.endswith(".md") and path.startswith(("chapters/", "matter/")):
            match = re.match(r"\A---\n(.*?)\n---(?:\n|$)", text, re.S)
            data = yaml.safe_load(match[1]) if match else {}
            return {"approved": (data or {}).get("status") == "approved", "approvals": {k: bool(((data or {}).get("approvals") or {}).get(k)) for k in ("writing", "section")}}
        if path.endswith((".yml", ".yaml")) and path.startswith(("images/", "reference-images/", "series/")):
            data = yaml.safe_load(text) or {}
            return {"approved": data.get("status") == "approved", "edition": data.get("current_edition")}
        return None

    def _guard_approval_changes(self, trace, repo, head, entries, branch=None):
        # Nur relevante Dateien nachlesen, stets vom zuvor geprüften Commit.
        candidates = [e for e in entries if e["path"] in ("approvals.yml", "ghostwriter.yml")
                      or (e["path"].endswith((".md", ".yml", ".yaml")) and e["path"].startswith(("chapters/", "matter/", "images/", "reference-images/", "series/")))]
        changed = False
        for item in candidates:
            old = self._read_utf8(trace, repo, item["path"], head, missing_ok=True)
            before = old.get("content") if old else None
            before_state = self._privileged_state(item["path"], before)
            after_state = self._privileged_state(item["path"], item["content"])
            if (item["path"].endswith(".md") and isinstance(before_state, dict)
                    and before_state.get("approved") and after_state.get("approved")
                    and before != item["content"]):
                raise ValueError("Nicht gespeichert: abgeschlossenen Text zuerst wieder öffnen.")
            if before_state != after_state:
                changed = True
        if changed:
            data = self._read_utf8(trace, repo, "approvals.yml", head, missing_ok=True)
            log = yaml.safe_load(data.get("content") or "") or {} if data else {}
            delegation = (log.get("authority") or {}).get("delegation")
            for item in entries:
                if item["path"] == "approvals.yml":
                    proposed = yaml.safe_load(item["content"] or "") or {}
                    delegation = (proposed.get("authority") or {}).get("delegation") or delegation
            checker = ReviewAuthority(lambda path, data=None: self._http(trace, "POST" if data is not None else "GET", path, data=data), repo)
            login = checker.authorize(_WRITE_USER.get(), delegation, branch[len("ghostwriter/"):] if branch and branch.startswith("ghostwriter/") else branch)
            for item in entries:
                if item["path"] != "approvals.yml":
                    continue
                updated = yaml.safe_load(item["content"] or "") or {}
                previous_entries = log.get("entries") or []
                new_entries = updated.get("entries") or []
                if new_entries[:len(previous_entries)] != previous_entries:
                    raise ValueError("Freigabeprotokoll darf nur ergänzt, nicht umgeschrieben werden.")
                if any(str(e.get("by", "")).casefold() != login.casefold() for e in new_entries[len(previous_entries):]):
                    raise ValueError("Freigabename muss dem verifizierten persönlichen Konto entsprechen.")

    def _read_utf8(self, trace, repo, path, branch=None, max_bytes=None, missing_ok=False):
        d = self._http(trace, "GET", self._repo(repo)+"/contents/"+self._path(path),
                       {"ref": branch} if branch else {}, expected=(200, 404) if missing_ok else (200,))
        if missing_ok and isinstance(d, dict) and "type" not in d:
            return None  # 404: Datei fehlt am Lesestand.
        if not isinstance(d, dict) or d.get("type") != "file":
            raise ValueError("Pfad ist keine normale Datei.")
        limit = self.valves.MAX_FILE_BYTES if max_bytes is None else max_bytes
        if d.get("size", 0) > limit or d.get("encoding") != "base64":
            raise ValueError("Datei zu groß oder Kodierung nicht unterstützt.")
        raw = base64.b64decode(d["content"])
        if len(raw) > limit:
            raise ValueError("Datei zu groß.")
        return {"path": path, "sha": d["sha"], "content": raw.decode("utf-8")}

    def _start_context_present(self, messages, snapshot):
        """Nur vollständige echte Werkzeugergebnisse zählen, keine Benutzerzitate."""
        for message in messages or []:
            if not isinstance(message, dict) or message.get("role") != "tool":
                continue
            content = message.get("content")
            if not isinstance(content, str):
                continue
            try:
                payload = json.loads(content)
            except ValueError:
                continue
            if not isinstance(payload, dict) or payload.get("ok") is not True:
                continue
            result = payload.get("result")
            if (isinstance(result, dict) and result.get("startup_receipt") == snapshot["startup_receipt"]
                    and result.get("content") == snapshot["content"]):
                return True
        return False

    async def read_start_md(self, __chat_id__: Optional[str] = None, __user__: Optional[dict] = None,
                            __metadata__: Optional[dict] = None, __messages__: Optional[list] = None,
                            __id__: Optional[str] = None) -> str:
        """Lädt den kurzen GhostWriter-Einstieg beim Chatbeginn. Keine normalen Parameter nötig.
        Nach erfolgreichem Laden nicht erneut aufrufen. Bereits vorhandene Anweisungen
        ergeben nur einen kurzen Status. Nur die Benutzernachricht „Start neu laden“
        oder „Reload start“ fordert eine neue GitHub-Fassung an. Inhalt intern befolgen,
        nicht als Antwort abschreiben. Chat- und Benutzerkennung liefert Open WebUI.
        """
        def op(trace):
            metadata = __metadata__ or {}
            chat = __chat_id__ or metadata.get("chat_id")
            user = (__user__ or {}).get("id") or metadata.get("user_id")
            if not isinstance(chat, str) or not chat or not isinstance(user, str) or not user:
                raise ValueError("Start nicht geladen: Open WebUI muss Chat-ID und Benutzer-ID bereitstellen.")
            if __chat_id__ and metadata.get("chat_id") and __chat_id__ != metadata["chat_id"]:
                raise ValueError("Widersprüchliche Chat-Kennung; Start nicht geladen.")
            repo = self._instance_repo()
            root = self._repo(repo)  # Freigabe auch bei einem gespeicherten Einstieg erneut prüfen.
            branch = self.valves.START_BRANCH.strip()
            # Getrennte Zustände je Benutzer, Chat, Werkzeug, Repo, Branch und Zugang.
            # Weder Token noch persönliche IDs werden im Zustandsschlüssel gespeichert.
            credential = hashlib.sha256(self.valves.GITHUB_TOKEN.encode()).hexdigest()
            key = hashlib.sha256(json.dumps([user, chat, __id__ or "ghostwriter-github", repo.lower(),
                                             branch, credential]).encode()).hexdigest()
            latest = metadata.get("user_message") or {}
            if not latest and __messages__:
                latest = next((m for m in reversed(__messages__) if m.get("role") == "user"), {})
            command = latest.get("content")
            reload_requested = isinstance(command, str) and command.strip().casefold() in ("start neu laden", "reload start")
            message_id = metadata.get("user_message_id") or latest.get("id")
            if reload_requested and not message_id:
                raise ValueError("Zum ausdrücklichen Neuladen fehlt die Benutzer-Nachrichten-ID von Open WebUI.")
            try:
                state_dir = Path(self.valves.START_STATE_DIR)
                state_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
                path = state_dir / "startup.sqlite3"
                db = sqlite3.connect(path, timeout=2*self.valves.TIMEOUT+10, isolation_level=None)
                try:
                    path.chmod(0o600)
                    db.execute("CREATE TABLE IF NOT EXISTS startup (scope TEXT PRIMARY KEY, snapshot TEXT NOT NULL)")
                    # Sperre schützt auch mehrere Threads, Tools-Instanzen und Worker.
                    db.execute("BEGIN IMMEDIATE")
                    row = db.execute("SELECT snapshot FROM startup WHERE scope = ?", (key,)).fetchone()
                    snapshot = json.loads(row[0]) if row else None
                    refresh = reload_requested and (snapshot is None or snapshot.get("reload_message_id") != message_id)
                    fetched = snapshot is None or refresh
                    if fetched:
                        selected = branch or self._http(trace, "GET", root)["default_branch"]
                        try:
                            data = None
                            if self.valves.START_VARIANT == "openwebui":
                                # Eigener Einstieg ohne Widgets, Skripte und Schreibabläufe (#204).
                                data = self._read_utf8(trace, repo, "docs/start/einstieg-openwebui.md", selected,
                                                       self.valves.MAX_START_BYTES, missing_ok=True)
                            if data is None:
                                data = self._read_utf8(trace, repo, "START.md", selected, self.valves.MAX_START_BYTES)
                        except ValueError as error:
                            raise ValueError(str(error) + " Für den Einstieg ist die kurze, im GhostWriter-Update erzeugte START.md erforderlich.") from None
                        if self.valves.GITHUB_TOKEN in data["content"]:
                            raise ValueError("START.md enthält den Zugangstoken und wird nicht gespeichert.")
                        receipt = hashlib.sha256((key + data["sha"] + data["content"]).encode()).hexdigest()
                        snapshot = {**data, "repo": repo, "branch": selected,
                                    "startup_receipt": receipt, "reload_message_id": message_id if reload_requested else None}
                        db.execute("INSERT OR REPLACE INTO startup (scope, snapshot) VALUES (?, ?)",
                                   (key, json.dumps(snapshot, ensure_ascii=False)))
                    if len(snapshot["content"].encode("utf-8")) > self.valves.MAX_START_BYTES:
                        raise ValueError("Gespeicherter Einstieg überschreitet MAX_START_BYTES; kurze START.md erzeugen und ausdrücklich neu laden.")
                    db.execute("COMMIT")
                finally:
                    db.close()  # Unvollständige/fehlgeschlagene Initialisierung wird zurückgerollt.
            except (OSError, sqlite3.Error):
                raise ValueError("Startzustand nicht verfügbar. START_STATE_DIR muss im beschreibbaren, persistenten Datenvolume liegen.") from None
            present = self._start_context_present(__messages__, snapshot)
            result = {k: snapshot[k] for k in ("repo", "branch", "path", "sha", "startup_receipt")}
            result.update({"fetched": fetched, "already_loaded": not fetched,
                           "context_restored": not fetched and not present})
            if fetched or not present:
                result["content"] = snapshot["content"]
                result["message"] = "Einstieg intern lesen, Dateiinhalt nicht ausgeben. Beim normalen Start kurz begrüßen und danach die aktuelle Bibliothek mit Lesewerkzeugen laden und anzeigen. Bei konkreter Benutzeranfrage diese direkt bearbeiten."
            else:
                result["message"] = "Einstieg bereits im Chat vorhanden. Kein GitHub-Abruf. Jetzt Benutzeranfrage bearbeiten; Startwerkzeug nicht wiederholen."
            if fetched:
                try:
                    scope = self._navigation_scope(repo, __chat_id__, __user__, __metadata__, __id__)
                    library = self._signed_library(self._library_view(trace, repo, snapshot["branch"] if not branch else None), scope)
                    result["view"] = library["view"]
                    result["books"] = library["books"]
                    result["library_source"] = {key: library[key] for key in ("path", "branch", "sha", "source_kind")}
                    result["message"] = "START.md intern lesen. Beim normalen Start einen kurzen Willkommenssatz und danach die fertige Bibliotheksansicht aus view unverändert anzeigen. Nicht selbst JSON in eine Ansicht umdeuten. Bei konkreter Buchanfrage diese direkt bearbeiten."
                except (ValueError, KeyError, TypeError) as error:
                    result["library_error"] = str(error)
                    result["message"] = "Einstieg geladen, Bibliotheksansicht fehlgeschlagen. library_error verständlich melden; keine leere Bibliothek und keine Platzhalter erfinden. Erneuter Bibliotheksabruf über show_library."
            return result
        return await self._run(op)

    async def get_repo(self, repo: str) -> str:
        """Liest Repository, Standard-Branch und verfügbare Berechtigungsangaben. Kein Schreibtest."""
        def op(t):
            d = self._http(t, "GET", self._repo(repo))
            return {k: d.get(k) for k in ("full_name", "default_branch", "private", "permissions", "html_url")}
        return await self._run(op)

    async def list_dir(self, repo: str, path: str = "", branch: Optional[str] = None) -> str:
        """Listet Dateien und Verzeichnisse. branch explizit setzen, um den richtigen Buchstand zu lesen."""
        def op(t):
            d = self._http(t, "GET", self._repo(repo)+"/contents/"+(self._path(path) if path else ""), {"ref": branch} if branch else {})
            if not isinstance(d, list):
                raise ValueError("Pfad ist eine Datei.")
            return [{k: i.get(k) for k in ("type", "path", "sha", "size")} for i in d]
        return await self._run(op)

    async def read_file(self, repo: str, path: str, branch: Optional[str] = None) -> str:
        """Liest eine UTF-8-Datei samt Datei-SHA. branch kann auch eine Commit-SHA für einen konsistenten Lesestand sein."""
        return await self._run(lambda t: self._read_utf8(t, repo, path, branch))

    async def get_branches(self, repo: str) -> str:
        """Listet alle Branches mit Head-SHA, einschließlich buch/* und ghostwriter/* ."""
        return await self._run(lambda t: [{"name": d["name"], "sha": d["commit"]["sha"]} for d in self._pages(t, self._repo(repo)+"/branches")])

    async def get_head(self, repo: str, branch: str) -> str:
        """Liest die aktuelle Head-SHA. Vor Änderungen als expected_head_sha merken."""
        return await self._run(lambda t: self._http(t, "GET", self._repo(repo)+"/git/ref/heads/"+quote(branch, safe="/")))

    async def create_branch(self, repo: str, new_branch_name: str, source_branch: str, __user__: Optional[dict] = None) -> str:
        """Legt einen Branch an. Buch-Branches nie mit dem Standard-Branch zusammenführen."""
        def op(t):
            root = self._repo(repo)
            sha = self._http(t, "GET", root+"/git/ref/heads/"+quote(source_branch, safe="/"))["object"]["sha"]
            return self._http(t, "POST", root+"/git/refs", data={"ref": "refs/heads/"+new_branch_name, "sha": sha}, expected=(201,))
        return await self._write_run(repo, op, __user__)

    async def compare_commits(self, repo: str, base_sha: str, head_sha: str) -> str:
        """Vergleicht Stände. Bei 300 Dateien ist die GitHub-Dateiliste möglicherweise unvollständig: neu lesen und nicht blind schreiben."""
        def op(t):
            d = self._http(t, "GET", self._repo(repo)+"/compare/"+quote(base_sha, safe="")+"..."+quote(head_sha, safe=""))
            files = d.get("files", [])
            return {"status": d.get("status"), "files_may_be_truncated": len(files) >= 300,
                    "files": [{k: f.get(k) for k in ("filename", "previous_filename", "status", "patch")} for f in files]}
        return await self._run(op)

    async def commit_files(self, repo: str, branch: str, files_json: str, commit_message: str, expected_head_sha: str, __user__: Optional[dict] = None) -> str:
        """Speichert alle Dateien einer Aufgabe in GENAU EINEM Commit. Keine Einzelschreibaufrufe. Nur nach erforderlicher Benutzerfreigabe verwenden. Bei neuer Head-SHA abbrechen und neu lesen.
        :param files_json: JSON-Liste: [{"path":"datei.md","content":"vollständiger UTF-8-Text"}]. content:null löscht eine Datei.
        :param branch: Normalerweise ghostwriter/<buch-branch>; neuer Buch-Branch nur beim ausdrücklich beauftragten Anlegen.
        :param expected_head_sha: Zuvor gelesene vollständige Branch-Head-SHA.
        :param commit_message: Deutsche Nachricht nach START.md, mit GhostWriter-Aktion im Nachrichtentext.
        """
        def op(t):
            root = self._repo(repo)
            entries = json.loads(files_json)
            if not isinstance(entries, list) or not entries:
                raise ValueError("files_json muss eine nichtleere Liste sein.")
            seen = set()
            for item in entries:
                self._path(item["path"])
                if item["path"] in seen:
                    raise ValueError("Doppelter Dateipfad.")
                seen.add(item["path"])
                text = item["content"]
                if text is not None and (not isinstance(text, str) or len(text.encode("utf-8")) > self.valves.MAX_FILE_BYTES):
                    raise ValueError("Dateiinhalt ungültig oder zu groß.")
                if isinstance(text, str) and any(token and token in text for token in (self.valves.GITHUB_TOKEN, _WRITE_TOKEN.get())):
                    raise ValueError("Token darf nicht gespeichert werden.")
            if any(token and token in commit_message for token in (self.valves.GITHUB_TOKEN, _WRITE_TOKEN.get())):
                raise ValueError("Token darf nicht in der Commit-Nachricht stehen.")
            if not re.fullmatch(r"[0-9a-fA-F]{40}", expected_head_sha) or not commit_message.strip():
                raise ValueError("Vollständige expected_head_sha und Commit-Nachricht erforderlich.")
            ref = root+"/git/ref/heads/"+quote(branch, safe="/")
            head = self._http(t, "GET", ref)["object"]["sha"]
            if head != expected_head_sha:
                raise ValueError("Nicht gespeichert: Branch wurde inzwischen geändert. Neu lesen und abgleichen.")
            self._guard_approval_changes(t, repo, head, entries, branch)
            commit = self._http(t, "GET", root+"/git/commits/"+head)
            tree = []
            for item in entries:
                if item["content"] is None:
                    tree.append({"path": item["path"], "mode": "100644", "type": "blob", "sha": None})
                else:
                    blob = self._http(t, "POST", root+"/git/blobs", data={"content": item["content"], "encoding": "utf-8"}, expected=(201,))
                    tree.append({"path": item["path"], "mode": "100644", "type": "blob", "sha": blob["sha"]})
            new_tree = self._http(t, "POST", root+"/git/trees", data={"base_tree": commit["tree"]["sha"], "tree": tree}, expected=(201,))
            if new_tree["sha"] == commit["tree"]["sha"]:
                return {"changed": False, "message": "Nichts geändert", "sha": head}
            new_commit = self._http(t, "POST", root+"/git/commits", data={"message": commit_message, "tree": new_tree["sha"], "parents": [head]}, expected=(201,))
            # Konflikte werden mit force:false abgewiesen, nicht überschrieben.
            if self._http(t, "GET", ref)["object"]["sha"] != head:
                raise ValueError("Nicht gespeichert: Branch inzwischen geändert; vorbereiteter Commit nicht veröffentlicht.")
            self._http(t, "PATCH", root+"/git/refs/heads/"+quote(branch, safe="/"), data={"sha": new_commit["sha"], "force": False})
            return {"changed": True, "sha": new_commit["sha"], "branch": branch, "message": "Gespeichert; PR/Übernahme separat prüfen."}
        return await self._write_run(repo, op, __user__)

    async def list_pull_requests(self, repo: str, state: str = "open") -> str:
        """Listet Pull Requests mit Head- und Ziel-Branch; passenden GhostWriter-PR exakt zuordnen."""
        def op(t):
            return [{"number": d["number"], "title": d["title"], "head": d["head"]["ref"], "head_sha": d["head"]["sha"], "base": d["base"]["ref"], "url": d["html_url"]} for d in self._pages(t, self._repo(repo)+"/pulls", {"state": state})]
        return await self._run(op)

    async def get_pull_request(self, repo: str, pull_number: int) -> str:
        """Liest PR-Zustand, Head, Ziel und Merge-Status."""
        return await self._run(lambda t: self._http(t, "GET", self._repo(repo)+f"/pulls/{pull_number}"))

    async def create_pull_request(self, repo: str, title: str, head_branch: str, base_branch: str, body: str = "", __user__: Optional[dict] = None) -> str:
        """Erstellt PR. Für Buchänderungen Titel GhostWriter: offene Änderungen und Ziel Buch-Branch verwenden."""
        return await self._write_run(repo, lambda t: self._http(t, "POST", self._repo(repo)+"/pulls", data={"title": title, "head": head_branch, "base": base_branch, "body": body}, expected=(201,)), __user__)

    async def merge_pull_request(self, repo: str, pull_number: int, expected_head_sha: str, __user__: Optional[dict] = None) -> str:
        """Übernimmt PR mit Merge-Commit, nur nach ausdrücklicher Übernahmebestätigung oder geprüftem changes.auto_merge:true. Auflagen benötigen eigene Bestätigung. Kein Freigabeersatz."""
        def op(t):
            root = self._repo(repo)
            pr = self._http(t, "GET", root+f"/pulls/{pull_number}")
            if pr["head"]["sha"] != expected_head_sha:
                raise ValueError("Nicht übernommen: Änderungspaket inzwischen geändert.")
            base_sha = pr["base"]["sha"]
            compared = self._http(t, "GET", root+"/compare/"+base_sha+"..."+expected_head_sha)
            files = compared.get("files")
            if not isinstance(files, list) or len(files) >= 300:
                raise ValueError("Nicht übernommen: Änderungsumfang nicht vollständig prüfbar.")
            entries = []
            for item in files:
                path = item["filename"]
                relevant = lambda p: p in ("approvals.yml", "ghostwriter.yml") or (p.endswith((".md", ".yml", ".yaml")) and p.startswith(("chapters/", "matter/", "images/", "reference-images/", "series/")))
                if item.get("status") == "renamed" and relevant(item["previous_filename"]):
                    entries.append({"path": item["previous_filename"], "content": None})
                if relevant(path):
                    content = None if item.get("status") == "removed" else self._read_utf8(t, repo, path, expected_head_sha)["content"]
                    entries.append({"path": path, "content": content})
            self._guard_approval_changes(t, repo, base_sha, entries, pr["base"]["ref"])
            if self._http(t, "GET", root+"/git/ref/heads/"+quote(pr["base"]["ref"], safe="/"))["object"]["sha"] != base_sha:
                raise ValueError("Nicht übernommen: Buchstand inzwischen geändert.")
            d = self._http(t, "PUT", root+f"/pulls/{pull_number}/merge", data={"sha": expected_head_sha, "merge_method": "merge"})
            if not d.get("merged"):
                raise ValueError("Pull Request wurde nicht übernommen.")
            return d
        return await self._write_run(repo, op, __user__)

    async def delete_merged_work_branch(self, repo: str, pull_number: int, expected_head_sha: str, __user__: Optional[dict] = None) -> str:
        """Löscht ausschließlich den unveränderten ghostwriter/*-Branch eines bereits gemergten PR. Nie Buch-Branches löschen."""
        def op(t):
            root = self._repo(repo)
            pr = self._http(t, "GET", root+f"/pulls/{pull_number}")
            branch = pr["head"]["ref"]
            if not pr.get("merged") or branch != "ghostwriter/"+pr["base"]["ref"] or pr["head"]["repo"]["full_name"].lower() != repo.lower():
                raise ValueError("Kein übernommener PR mit passendem Arbeits-Branch.")
            sha = self._http(t, "GET", root+"/git/ref/heads/"+quote(branch, safe="/"))["object"]["sha"]
            if sha != expected_head_sha or sha != pr["head"]["sha"]:
                raise ValueError("Arbeits-Branch hat neue Änderungen; nicht gelöscht.")
            self._http(t, "DELETE", root+"/git/refs/heads/"+quote(branch, safe="/"), expected=(204,))
            return {"deleted": branch}
        return await self._write_run(repo, op, __user__)

    async def list_commits(self, repo: str, branch: str, per_page: int = 5) -> str:
        """Liest die letzten 1–100 Commits mit SHA und Nachricht."""
        def op(t):
            d = self._http(t, "GET", self._repo(repo)+"/commits", {"sha": branch, "per_page": max(1, min(per_page, 100))})
            return [{"sha": c["sha"], "message": c["commit"]["message"]} for c in d]
        return await self._run(op)

    async def list_issues(self, repo: str, state: str = "open") -> str:
        """Listet Issues ohne Pull Requests. Programmfehler im upstream.repo suchen."""
        return await self._run(lambda t: [{"number": i["number"], "title": i["title"], "state": i["state"]} for i in self._pages(t, self._repo(repo)+"/issues", {"state": state}) if "pull_request" not in i])

    async def create_pr_review(self, repo: str, pull_number: int, body: str, event: str = "COMMENT", __user__: Optional[dict] = None) -> str:
        """Nur auf ausdrücklichen Benutzerauftrag einen GitHub-Review abgeben. Normale Reviews ersetzen keine Buchfreigabe. Für persönliche Inhaltsnachweise den vollständigen vorbereiteten JSON-Text verwenden; Speicherung allein bestätigt den Nachweis nicht."""
        def op(t):
            if event not in ("COMMENT", "APPROVE", "REQUEST_CHANGES"):
                raise ValueError("Ungültiges Review-Ereignis.")
            return self._http(t, "POST", self._repo(repo)+f"/pulls/{pull_number}/reviews", data={"body": body, "event": event}, expected=(200, 201))
        return await self._write_run(repo, op, __user__)

    async def list_workflow_runs(self, repo: str, branch: str) -> str:
        """Liest die letzten 30 GitHub-Actions-Läufe eines Buch- oder Arbeits-Branchs."""
        def op(t):
            d = self._http(t, "GET", self._repo(repo)+"/actions/runs", {"branch": branch, "per_page": 30})
            return [{k: r.get(k) for k in ("id", "name", "status", "conclusion", "html_url", "head_sha")} for r in d["workflow_runs"]]
        return await self._run(op)

    async def dispatch_workflow(self, repo: str, workflow_file: str, branch: str, inputs_json: str = "{}", __user__: Optional[dict] = None) -> str:
        """Startet einen Workflow nur auf ausdrücklichen Auftrag und mit aktiviertem Valve. Niemals die Umwandlung Einzelbuch→Bibliothek starten; dafür GitHub verwenden."""
        def op(t):
            if not self.valves.ALLOW_WORKFLOW_DISPATCH:
                raise ValueError("Workflow-Start im Valve deaktiviert.")
            if workflow_file not in ("proof.yml", "manuscript.yml", "index.yml", "library.yml", "approval.yml"):
                raise ValueError("Nur proof.yml, manuscript.yml, index.yml, library.yml und approval.yml sind hier freigegeben. Veröffentlichung/Umwandlung bitte in GitHub starten.")
            inputs = json.loads(inputs_json)
            if not isinstance(inputs, dict) or any(not isinstance(k, str) or not isinstance(v, str) for k, v in inputs.items()):
                raise ValueError("inputs_json muss ein Objekt mit Zeichenketten sein.")
            if workflow_file not in ("proof.yml", "manuscript.yml", "approval.yml") and inputs:
                raise ValueError("Dieser Workflow hat keine Eingabefelder.")
            if workflow_file == "approval.yml":
                if (set(inputs) - {"action", "edition", "omnibus"} or not re.fullmatch(r"[1-9][0-9]*", inputs.get("edition", ""))
                        or inputs.get("action", "prepare") not in ("prepare", "check")
                        or (inputs.get("omnibus") and not re.fullmatch(r"ser-[a-z0-9-]+", inputs["omnibus"]))):
                    raise ValueError("Inhaltsnachweis: positive edition und optional omnibus (ser-...) erforderlich.")
            if workflow_file == "proof.yml" and (set(inputs)-{"formats"} or any(f.strip() not in {"pdf", "pdf_print", "booklet", "cover", "docx", "epub"} for f in inputs.get("formats", "pdf").split(","))):
                raise ValueError("Ungültige Probedruck-Formate.")
            if workflow_file == "manuscript.yml":
                fmt = inputs.get("format", "pdf")
                key = inputs.get("chapter", "")
                if set(inputs)-{"chapter", "format"} or fmt not in ("pdf", "md"):
                    raise ValueError("Manuskript ausgeben: nur chapter und format (pdf oder md).")
                if fmt == "pdf" and not re.fullmatch(r"\d*", key):
                    raise ValueError("Manuskript ausgeben: chapter ist eine Kapitelnummer oder leer.")
                if fmt == "md" and not re.fullmatch(r"\d+(\.\d+)?", key):
                    raise ValueError("Lesefassung (format md): chapter ist ein Kapitel (5) oder Abschnitt (5.1), nie das ganze Buch.")
            self._http(t, "POST", self._repo(repo)+"/actions/workflows/"+workflow_file+"/dispatches", data={"ref": branch, "inputs": inputs}, expected=(204,))
            return {"accepted": True, "message": "Start angefordert; Erfolg mit list_workflow_runs prüfen.", "workflow": workflow_file, "branch": branch}
        return await self._write_run(repo, op, __user__)
