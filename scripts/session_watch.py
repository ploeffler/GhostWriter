#!/usr/bin/env python3
"""Sitzungs-Wecker: weckt ruhende Arbeitssitzungen, solange sie eine Zeile halten.

Eine OpenHands-Sitzung läuft nur, solange eine Nachricht eintrifft. Nach dem
Zugende bleibt sie liegen, die Sandbox pausiert nach rund 20 Minuten. Ohne
Wecker steht die Arbeit über Nacht still (#1393).

Das Skript prüft je Rolle, ob sie laut `in-arbeit:`-Label noch eine Zeile hält,
und weckt genau dann: `resume` bei pausierter Sandbox, danach eine Nachricht mit
`run`. Kein neuer Lauf, keine neue Sitzung, kein neuer Sandbox-Start.

Regeln:

- Rollen kommen aus dem Titel der Sitzung ("GW-CODE: ..."); die jüngste je Rolle
  zählt.
- Geweckt wird nur für eine **freigegebene** Zeile aus der Queue (#1609): Das
  `in-arbeit:<rolle>`-Label allein reicht nicht, es sagt nur „zugewiesen“. Ist keine
  Zeile freigegeben, bleibt der Wecker still und nennt den Grund im Protokoll.
- Die Zeile wird mit Q-Nummer, Issue und Stand aus der Coder- und der Stand-Spalte
  gelesen; erledigte, blockierte und geschlossene Zeilen wecken nicht.
- Nicht geweckt wird, wenn die Sitzung läuft oder in den letzten `RUHE_SEKUNDEN`
  aktiv war.
- Höchstens `MAX_WECKEN` Wecken je Lauf, jede Rolle höchstens einmal.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
import urllib.error
import urllib.request
from datetime import datetime, timezone

API = os.environ.get("GW_OPENHANDS_API", "https://app.all-hands.dev/api/v1")
RUHE_SEKUNDEN = 600
MAX_WECKEN = 6
QUEUE_ISSUE = 806
VERTEILUNG_MARKE = "<!-- verteilung -->"
ROLLEN = ("GW-CODEBOSS", "GW-CODE", "GW-CODE-2", "GW-CODE-3", "GW-CODE-4", "GW-CODE-5", "GW-AGENT", "GW-MERGE")
LABEL_PRAEFIX = "in-arbeit:"
CODER = ("GW-CODE", "GW-CODE-2", "GW-CODE-3", "GW-CODE-4", "GW-CODE-5")


def rolle_aus_titel(titel):
    """Rolle aus dem Sitzungstitel ("GW-CODE-2: v1.9.19 Bereitschaft")."""
    kopf = (titel or "").split(":", 1)[0].strip()
    return kopf if kopf in ROLLEN else None


def rolle_aus_label(label):
    """Rolle aus einem `in-arbeit:`-Label ("in-arbeit:code" -> GW-CODE)."""
    name = label.get("name") if isinstance(label, dict) else str(label)
    if not name or not name.startswith(LABEL_PRAEFIX):
        return None
    wert = name[len(LABEL_PRAEFIX):].strip().lower()
    if not wert:
        return None
    rolle = wert.upper() if wert.startswith("gw-") else "GW-" + wert.upper()
    return rolle if rolle in ROLLEN else None


def gruene_prs(repo):
    """Nummern offener PRs mit grünen Prüfungen (mergeable_state "clean"); nur REST, kein GraphQL."""
    def lesen(pfad):
        out = subprocess.run(["gh", "api", pfad], capture_output=True, text=True)
        if out.returncode != 0:
            return None
        try:
            return json.loads(out.stdout or "null")
        except ValueError:
            return None

    offene = lesen(f"repos/{repo}/pulls?state=open&per_page=50") or []
    nummern = []
    for pr in offene:
        einzeln = lesen(f"repos/{repo}/pulls/{pr.get('number')}")
        if isinstance(einzeln, dict) and einzeln.get("mergeable_state") == "clean":
            nummern.append(pr["number"])
    return nummern


def haltende_rollen(issues):
    """Rollen mit offener Zeile: {Rolle: [Issue-Nummern]}."""
    haelt = {}
    for issue in issues or ():
        if "pull_request" in issue:
            continue
        for label in issue.get("labels") or ():
            rolle = rolle_aus_label(label)
            if rolle:
                haelt.setdefault(rolle, []).append(issue.get("number"))
    return {rolle: sorted(n for n in nummern if n) for rolle, nummern in haelt.items()}


ROLLEN_MUSTER = re.compile(r"\b(GW-CODE-[2-5]|GW-CODE|GW-AGENT)\b")


STAND_SPALTEN = ("stand", "status", "zustand", "übergabe")
# Die Rolle steht in der Coder-Spalte; ältere Tabellen tragen sie im Stand (#1609).
ROLLEN_SPALTEN = ("coder", "spur", "rolle", "zugewiesen", "bearbeiter")
ERLEDIGT_WORTE = ("erledigt", "blockiert", "gemergt", "abgeschlossen", "abgenommen", "geschlossen")
# Freigabe der Zeile (#1609): „angelegt, nicht freigegeben“ ist zugewiesen, nicht freigegeben.
KEINE_FREIGABE_WORTE = ("nicht freigegeben", "nicht freigeben", "angelegt", "reserviert",
                        "wartet", "zurückgestellt", "offen", "später")
FREIGABE_WORTE = ("freigegeben", "freigabe", "gestartet", "in arbeit", "läuft")
FREIGABE_MUSTER = re.compile(r"\bGW-(?:CODE(?:-[2-5])?|AGENT)\b\s*\(?\s*\d+\s*/\s*\d+")


def _zellen(zeile):
    return [zelle.strip() for zelle in (zeile or "").strip().strip("|").split("|")]


def _ist_kopf(zellen):
    """Kopfzeile einer Queue-Tabelle: „Nr" oder „Q" vorn, irgendwo „Issue" (#1689)."""
    return zellen[0].lower() in ("nr", "q", "q-nr", "qnr") or any(
        zelle.lower() == "issue" for zelle in zellen
    )


def _spalte(kopf, namen, vorgabe):
    """Index der ersten Spalte, deren Kopf einen der Namen trägt; sonst `vorgabe`."""
    for name in namen:
        for i, zelle in enumerate(kopf):
            if name in zelle.lower():
                return i
    return vorgabe


def freigegeben(stand):
    """Ist die Zeile freigegeben (#1609)?

    Freigegeben heißt: der Stand nennt „freigegeben“, „gestartet“ oder „in Arbeit“,
    oder er trägt die Planform mit Zähler („GW-CODE 1/4“). „angelegt“, „nicht
    freigegeben“, „reserviert“, „wartet“ und „offen“ sind zugewiesen, nicht
    freigegeben – eine solche Zeile weckt niemanden.
    """
    text = (stand or "").lower()
    if not text:
        return False
    if any(wort in text for wort in KEINE_FREIGABE_WORTE):
        return False
    if any(wort in text for wort in FREIGABE_WORTE):
        return True
    return bool(FREIGABE_MUSTER.search(stand or ""))


def freigegebene_zeilen(queue):
    """Queue-Zeilen ohne zugewiesene, aber nicht freigegebene (#1609)."""
    return {
        rolle: [zeile for zeile in (zeilen or ()) if freigegeben(zeile[2])]
        for rolle, zeilen in (queue or {}).items()
        if any(freigegeben(zeile[2]) for zeile in (zeilen or ()))
    }


def queue_zeilen(text):
    """Zeilen je Rolle laut Queue-Tabelle: {Rolle: [(Q-Nr, Issue, Stand)]}.

    Der Stand steht nicht immer in der letzten Zelle: Wellen-Tabellen hängen
    eine Abnahme- oder Verträglichkeitsspalte an, die Rollennamen enthält
    (#1609). Gelesen wird deshalb die Stand-Spalte laut Kopfzeile; ohne
    Kopfzeile bleibt es bei der letzten Zelle. Die Rolle steht in der
    Coder-Spalte („Coder“, „Spur“, „Rolle“); nur ohne solche Spalte wird sie im
    Stand gesucht.
    """
    kopf = []
    haelt = {}
    for zeile in (text or "").splitlines():
        zellen = _zellen(zeile)
        if len(zellen) < 4:
            continue
        if _ist_kopf(zellen):
            kopf = zellen
            continue
        if not zellen[0].startswith("Q"):
            continue
        stand = zellen[_spalte(kopf, STAND_SPALTEN, len(zellen) - 1)]
        if any(wort in stand.lower() for wort in ERLEDIGT_WORTE):
            continue
        rolle_spalte = _spalte(kopf, ROLLEN_SPALTEN, None)
        rolle_zelle = zellen[rolle_spalte] if rolle_spalte is not None and rolle_spalte < len(zellen) else ""
        # Eine Spur-Spalte trägt manchmal nur Buchstaben (Spur B); dann steht die Rolle im Stand.
        treffer = ROLLEN_MUSTER.search(rolle_zelle) or ROLLEN_MUSTER.search(stand)
        if not treffer:
            continue
        # Eine Zeile darf mehrere Issues tragen („#1609, #1465, #1432“): je Issue ein Eintrag,
        # damit die Prüfung auf offene und erledigte Issues greift.
        feld = zellen[_spalte(kopf, ("issue",), 1)]
        nummern = [int(n) for n in re.findall(r"#(\d+)", feld)] or (
            [int(feld)] if feld.strip().isdigit() else []
        )
        for nummer in nummern:
            haelt.setdefault(treffer.group(1), []).append((zellen[0], nummer, stand))
    return haelt


def rollen_aus_queue(text):
    """Rollen mit Zeile laut Queue-Tabelle: {Rolle: [Issue-Nummern]}.

    Die Queue in #806 ist die zweite Quelle: fehlt einer Spur das
    `in-arbeit:`-Label (#1610), gilt ihre Zeile sonst als unverteilt.
    """
    return {
        rolle: sorted({nummer for _, nummer, _ in zeilen})
        for rolle, zeilen in queue_zeilen(text).items()
    }


def queue_offen(queue, offen_nummern):
    """Queue-Zeilen ohne geschlossene Issues (#1609).

    Der Wecktext nennt sonst Zeilen, deren Issue längst zu ist – die Rolle
    sucht dann Arbeit, die es nicht mehr gibt.
    """
    offen = set(offen_nummern or ())
    return {
        rolle: [zeile for zeile in (zeilen or []) if zeile[1] in offen]
        for rolle, zeilen in (queue or {}).items()
    }


def erledigt_nummern(text):
    """Issue-Nummern, deren eigene Queue-Zeile „erledigt" meldet.

    Die Verteilung kann aus einem älteren Kommentar stammen und andere
    Q-Nummern tragen als der Rumpf: Q408 zeigte dort auf #1581, im Rumpf auf
    #1110. Steht das Issue im Rumpf selbst auf erledigt, gilt es als erledigt –
    sonst weckt der Wecker eine Zeile, die längst ausgeliefert ist.
    """
    nummern, kopf = set(), []
    for zeile in (text or "").splitlines():
        zellen = _zellen(zeile)
        if len(zellen) < 4:
            continue
        if _ist_kopf(zellen):
            kopf = zellen
            continue
        if not zellen[0].startswith("Q"):
            continue
        stand = zellen[_spalte(kopf, STAND_SPALTEN, len(zellen) - 1)]
        if not any(wort in stand.lower() for wort in ERLEDIGT_WORTE):
            continue
        nummer = zellen[_spalte(kopf, ("issue",), 1)].lstrip("#")
        if nummer.isdigit():
            nummern.add(int(nummer))
    return nummern


def rumpf_text(repo):
    """Rumpf der Queue (#806) für die Prüfung auf erledigte Zeilen."""
    ergebnis = subprocess.run(
        ["gh", "api", f"repos/{repo}/issues/{QUEUE_ISSUE}", "--jq", ".body"],
        capture_output=True, text=True, check=False,
    )
    return ergebnis.stdout if ergebnis.returncode == 0 else ""


def verteil_text(repo):
    """Gültige Zuteilung: neuester markierter Kommentar in #806, sonst der Rumpf.

    Andere Sitzungen überschreiben den Rumpf (#1610); ein Kommentar mit
    `VERTEILUNG_MARKE` bleibt stehen und gilt dann allein. Die Kommentare
    kommen seitenweise und ohne Sortierung, deshalb wird alles gelesen und
    der letzte markierte genommen.
    """
    def lesen(*argumente):
        ergebnis = subprocess.run(
            ["gh", "api", *argumente], capture_output=True, text=True, check=False,
        )
        return ergebnis.stdout if ergebnis.returncode == 0 else ""

    roh = lesen(
        "--paginate", "--slurp",
        f"repos/{repo}/issues/{QUEUE_ISSUE}/comments?per_page=100",
    )
    try:
        seiten = json.loads(roh or "[]")
    except ValueError:
        seiten = []
    kommentare = [k for seite in seiten for k in (seite or []) if isinstance(k, dict)]
    markiert = [
        k.get("body") or "" for k in kommentare
        if VERTEILUNG_MARKE in (k.get("body") or "")
    ]
    for text in reversed(markiert):
        if rollen_aus_queue(text):
            return text
    if markiert:
        return markiert[-1]
    return lesen(f"repos/{repo}/issues/{QUEUE_ISSUE}", "--jq", ".body")


def juengste(sitzungen, rolle):
    """Jüngste Sitzung der Rolle nach `updated_at`."""
    treffer = [s for s in sitzungen or () if rolle_aus_titel(s.get("title")) == rolle]
    if not treffer:
        return None
    return max(treffer, key=lambda s: s.get("updated_at") or "")


def alter_sekunden(sitzung, jetzt):
    """Sekunden seit der letzten Aktivität; None, wenn unbekannt."""
    wert = (sitzung or {}).get("updated_at")
    if not wert:
        return None
    try:
        zeit = datetime.fromisoformat(wert.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (jetzt - zeit).total_seconds()


def entscheide(sitzung, haelt, jetzt, ruhe=RUHE_SEKUNDEN):
    """(wecken, Grund) für eine Sitzung."""
    if not sitzung:
        return False, "keine Sitzung"
    if not haelt:
        return False, "hält keine Zeile"
    zustand = (sitzung.get("execution_status") or "").lower()
    if zustand == "running":
        return False, "läuft"
    if zustand == "finished":
        return True, "ist fertig und hält noch eine Zeile"
    if (sitzung.get("sandbox_status") or "").upper() != "RUNNING":
        return True, "Sandbox ist pausiert und hält eine Zeile"
    alter = alter_sekunden(sitzung, jetzt)
    if alter is not None and alter < ruhe:
        return False, f"vor {int(alter)} s aktiv"
    return True, "ruht mit offener Zeile"


def wecktext(rolle, nummern, zeilen=None):
    """Kurze Nachricht, die den nächsten Schritt verlangt, keinen Bericht."""
    if rolle == "GW-MERGE":
        liste = ", ".join(f"#{n}" for n in nummern[:8])
        return (
            f"{rolle}: {len(nummern)} grüne PRs warten: {liste}. Nacheinander mergen, "
            "Konflikte an den Coder zurückgeben, Zeilen abgeben. Kein Bericht."
        )
    if zeilen:
        gruppen = {}
        for qnr, nummer, stand in zeilen:
            gruppen.setdefault((qnr, stand), []).append(nummer)
        liste = "; ".join(
            f"{qnr} {', '.join(f'#{n}' for n in nummern)} ({stand})"
            for (qnr, stand), nummern in list(gruppen.items())[:6]
        )
        gruss = f"{rolle}: {len(gruppen)} freigegebene Zeile(n): {liste}."
    else:
        gruss = f"{rolle}: {', '.join(f'#{n}' for n in nummern[:6]) or 'die laufende Zeile'}."
    return (
        f"Weiter im Auftrag: {gruss} Bitte den nächsten Schritt ausführen, nicht berichten. "
        "Bei Blockade einen Übergabe-Kommentar schreiben und das Label abgeben."
    )


def nachricht(text):
    """Nutzlast für send-message: `content` ist eine Liste von Textblöcken."""
    return {"content": [{"type": "text", "text": text}], "run": True}


def _request(methode, pfad, schluessel, daten=None):
    """Aufruf an die OpenHands-API; gibt (Status, Antworttext) zurück."""
    url = API.rstrip("/") + pfad
    körper = json.dumps(daten).encode() if daten is not None else None
    anfrage = urllib.request.Request(url, data=körper, method=methode)
    anfrage.add_header("Authorization", f"Bearer {schluessel}")
    anfrage.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(anfrage, timeout=60) as antwort:
            return antwort.status, antwort.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as fehler:
        return fehler.code, fehler.read().decode("utf-8", "replace")
    except OSError as fehler:
        return 0, str(fehler)


def wecken(sitzung, text, schluessel, dry_run=False):
    """Sandbox fortsetzen (falls pausiert) und Nachricht mit `run` senden."""
    kennung = sitzung.get("id")
    if dry_run:
        return True, "Trockenlauf: würde wecken"
    sandbox = sitzung.get("sandbox_id")
    if sandbox and (sitzung.get("sandbox_status") or "").upper() == "PAUSED":
        status, _ = _request("POST", f"/sandboxes/{sandbox}/resume", schluessel)
        if status not in (200, 201, 202, 409):
            return False, f"resume fehlgeschlagen ({status})"
    status, antwort = _request(
        "POST", f"/app-conversations/{kennung}/send-message", schluessel,
        nachricht(text),
    )
    if status == 409 and sandbox:
        _request("POST", f"/sandboxes/{sandbox}/resume", schluessel)
        status, antwort = _request(
            "POST", f"/app-conversations/{kennung}/send-message", schluessel,
            nachricht(text),
        )
    if status in (200, 201, 202):
        return True, "geweckt"
    return False, f"send-message fehlgeschlagen ({status}): {antwort[:160]}"


def sitzungen_laden(schluessel):
    status, antwort = _request("GET", "/app-conversations/search?limit=50", schluessel)
    if status != 200:
        raise SystemExit(f"Sitzungen nicht lesbar ({status}): {antwort[:200]}")
    return json.loads(antwort).get("items", [])


def offene_issues(repo):
    """Alle offenen Issues mit Labels (ohne Pull Requests)."""
    issues, seite = [], 1
    while seite <= 5:
        ergebnis = subprocess.run(
            ["gh", "api", f"repos/{repo}/issues?state=open&per_page=100&page={seite}"],
            capture_output=True, text=True, check=False,
        )
        if ergebnis.returncode != 0:
            raise SystemExit(f"Issues nicht lesbar: {ergebnis.stderr[:200]}")
        teil = json.loads(ergebnis.stdout or "[]")
        issues.extend(teil)
        if len(teil) < 100:
            break
        seite += 1
    return issues


def version_aus_manifest(pfad="ghostwriter-manifest.yml"):
    """Programmversion aus dem Manifest; Grundlage für den Meilensteinnamen."""
    try:
        for zeile in Path(pfad).read_text(encoding="utf-8").splitlines():
            if zeile.startswith("version:"):
                return zeile.split(":", 1)[1].strip()
    except OSError:
        return None
    return None


def meilenstein_offen(repo, version):
    """Offene Issues im Meilenstein der Version (0, wenn nicht gefunden)."""
    ergebnis = subprocess.run(
        ["gh", "api", f"repos/{repo}/milestones?state=open&per_page=100"],
        capture_output=True, text=True, check=False,
    )
    if ergebnis.returncode != 0:
        return 0
    for meilenstein in json.loads(ergebnis.stdout or "[]"):
        if meilenstein.get("title") in (version, f"v{version}"):
            return int(meilenstein.get("open_issues") or 0)
    return 0


def verteilung_schief(haelt, offen=0):
    """True, wenn Zeilen offen sind und eine Coder-Spur leer steht, oder wenn
    eine Spur mehr als zwei Zeilen hält und eine andere leer ist."""
    if not haelt:
        return False
    frei = [r for r in CODER if r not in haelt]
    if offen and frei:
        return True
    return max(len(v) for v in haelt.values()) > 2 and bool(frei)


def boss_auftrag(haelt, offen, version):
    """Auftrag an den CODEBOSS: verteilen, wenn Zeilen offen und keine verteilt sind,
    oder wenn die Zeilen schief liegen (eine Spur alles, andere leer)."""
    if haelt and not verteilung_schief(haelt, offen):
        return None
    if not haelt and not offen:
        return None
    if not haelt:
        return (
            f"Verteile jetzt die {offen} offenen Zeilen des Meilensteins {version} auf "
            "GW-CODE, GW-CODE-2 und GW-CODE-3: Fundstellen prüfen, Label "
            "in-arbeit:<rolle> setzen, Zeilen mit gemeinsamen Dateien nacheinander "
            "statt parallel. Danach automerge bis der Meilenstein leer ist, erst dann "
            "den Release. Kein Bericht, keine Rückfrage."
        )
    verteilt = ", ".join(f"{rolle} {len(nummern)}" for rolle, nummern in sorted(haelt.items()))
    return (
        f"Die Zeilen des Meilensteins {version} liegen schief: {verteilt}. "
        "Verteile sie gleichmäßig auf GW-CODE, GW-CODE-2 und GW-CODE-3 um "
        "(Label in-arbeit:<rolle>), damit die ruhenden Spuren arbeiten. "
        "Kein Bericht, keine Rückfrage."
    )


def lauf(repo, schluessel, dry_run=False, nur_rolle=None, jetzt=None):
    """Weckt ruhende Rollen mit offener Zeile und den Boss bei unverteilter Arbeit."""
    jetzt = jetzt or datetime.now(timezone.utc)
    sitzungen = sitzungen_laden(schluessel)
    issues = offene_issues(repo)
    labels = haltende_rollen(issues)   # nur zur Meldung: ein Label allein weckt nicht (#1609)
    offen_nummern = {i.get("number") for i in issues if "pull_request" not in i}
    verteilung = verteil_text(repo)
    erledigt = erledigt_nummern(rumpf_text(repo) or verteilung)
    queue = freigegebene_zeilen(queue_offen(queue_zeilen(verteilung), offen_nummern))
    queue = {
        rolle: [zeile for zeile in zeilen if zeile[1] not in erledigt]
        for rolle, zeilen in queue.items()
    }
    queue = {rolle: zeilen for rolle, zeilen in queue.items() if zeilen}
    haelt = {
        rolle: sorted({nummer for _, nummer, _ in zeilen_der_rolle})
        for rolle, zeilen_der_rolle in queue.items()
    }
    gruene = gruene_prs(repo) if "GW-MERGE" in ROLLEN else []
    if gruene:
        haelt["GW-MERGE"] = gruene
    version = version_aus_manifest()
    offen = 0 if not version else meilenstein_offen(repo, version)
    protokoll, geweckt = [], 0
    for rolle in ROLLEN:
        if nur_rolle and rolle != nur_rolle:
            continue
        sitzung = juengste(sitzungen, rolle)
        if rolle == "GW-CODEBOSS":
            auftrag = boss_auftrag(haelt, offen, version)
            if not auftrag:
                protokoll.append(f"{rolle}: nicht geweckt (keine unverteilten Zeilen)")
                continue
            wecken_ja, grund = entscheide(sitzung, True, jetzt)
        else:
            zeilen = queue.get(rolle) or []
            nummern = haelt.get(rolle) or []
            if not nummern:
                marke = labels.get(rolle) or []
                protokoll.append(
                    f"{rolle}: nicht geweckt (keine freigegebene Zeile"
                    + (f"; Label ohne Zeile an {', '.join(f'#{n}' for n in marke[:5])}" if marke else "")
                    + ")"
                )
                continue
            auftrag = wecktext(rolle, nummern, zeilen)
            wecken_ja, grund = entscheide(sitzung, True, jetzt)
        if not wecken_ja:
            protokoll.append(f"{rolle}: nicht geweckt ({grund})")
            continue
        if geweckt >= MAX_WECKEN:
            protokoll.append(f"{rolle}: übersprungen (Grenze {MAX_WECKEN} erreicht)")
            continue
        ok, meldung = wecken(sitzung, auftrag, schluessel, dry_run)
        geweckt += 1 if ok else 0
        protokoll.append(f"{rolle}: {meldung}")
    return protokoll


def main(argv=None):
    zerleger = argparse.ArgumentParser(description="Ruhende Arbeitssitzungen wecken (#1393)")
    zerleger.add_argument("--repo", required=True, help="owner/repo")
    zerleger.add_argument("--rolle", choices=ROLLEN, help="nur diese Rolle prüfen")
    zerleger.add_argument("--dry-run", action="store_true", help="nur prüfen, nichts senden")
    argumente = zerleger.parse_args(argv)
    schluessel = os.environ.get("OPENHANDS_API_KEY")
    if not schluessel:
        print("OPENHANDS_API_KEY fehlt; Wecker kann nicht senden.", file=sys.stderr)
        return 2
    protokoll = lauf(argumente.repo, schluessel, argumente.dry_run, argumente.rolle)
    for zeile in protokoll:
        print(zeile)
    return 0


if __name__ == "__main__":
    sys.exit(main())
