#!/usr/bin/env python3
"""Medien-Aufträge bei fal.ai (#701): Bild, Video oder Ton über die Warteschlange von fal.ai, aufgerufen aus der Action „Medien erzeugen“.

Ablauf laut fal-Dokumentation (Queue, https://fal.ai/docs/documentation/model-apis/inference/queue.md, gelesen 28.11.2026):
1. Auftrag an `https://queue.fal.run/<modell>` senden (volle Modell-ID). Antwort: `request_id`, `status_url`, `response_url`.
   **Sofort sichern**, bevor gewartet wird.
2. Status über `status_url` abfragen. Fehlt sie (ältere Aufträge), wird sie gebaut: `https://queue.fal.run/<app>/requests/<id>/status`
   mit `app` = nur Eigentümer und App (z. B. `fal-ai/wan`); die volle Modell-ID ergäbe laut Doku HTTP 405.
   Werte: IN_QUEUE, IN_PROGRESS, COMPLETED. Ein COMPLETED mit `error`/`error_type` ist ein endgültiger Fehlschlag.
3. Ergebnis über `response_url` holen; das Video steht unter `video.url`, Bilder unter `images[].url`.
4. Datei laden (Hosts `*.fal.media`, `fal.run`, Ablage von fal unter `storage.googleapis.com/falserverless/`).
Ein Fehler nach dem Senden darf nie ein zweites, bezahltes Senden auslösen: gespeicherte `request_id` → nur abholen.

Der Schlüssel kommt aus der Umgebung (`FAL_KEY`, GitHub-Secret), geht nur an `https://queue.fal.run` (Kopf `Authorization: Key <FAL_KEY>`,
laut Doku) und steht nie in Dateien oder Ausgaben. Dieses Modul ruft nichts auf, solange es nur importiert wird; Tests ersetzen `call` und `download`.
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import figure_refs

BASE = 'https://queue.fal.run'
TIMEOUT = 60
ALLOWED_DOWNLOAD = ('fal.media', 'fal.run', 'fal.ai')
BUCKET = ('storage.googleapis.com', '/falserverless/')   # Ablage von fal (Beispiel-Ergebnis der Modellseite), nur dieser Pfad
FAILED = 422   # COMPLETED mit Fehler: endgültig, wie ein 4xx (Ablehnung wird nie automatisch wiederholt)


class FalError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def _error_text(raw):
    """Fal-JSON auf Meldung und Typ reduzieren, bevor eine Längenbegrenzung greift."""
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return str(raw)[:300]
    detail = data.get('detail') if isinstance(data, dict) else None
    if isinstance(detail, list):
        parts = [f'{item.get("msg")} [{item.get("type")}]' for item in detail
                 if isinstance(item, dict) and item.get('msg')]
        if parts:
            return '; '.join(parts)[:500]
    if isinstance(detail, str):
        return detail[:500]
    error = data.get('error') if isinstance(data, dict) else None
    return (str(error) if error is not None else str(raw))[:500]


def app_of(model):
    parts = str(model).strip('/').split('/')
    if len(parts) < 2 or not all(parts):
        raise FalError(f'Ungültiges Modell {model!r} (erwartet wie minimax/h3-max-turbo/image-to-video).')
    return '/'.join(parts[:2])


def call(url, data=None, key=None):
    """(Status, JSON). HTTP-Fehler kommen als Status zurück, nicht als Ausnahme; der Schlüssel erscheint nie in der Rückgabe."""
    headers = {'Content-Type': 'application/json'}
    if key:
        headers['Authorization'] = f'Key {key}'
    req = urllib.request.Request(url, data=None if data is None else json.dumps(data).encode('utf-8'), headers=headers,
                                 method='GET' if data is None else 'POST')
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        return e.code, {'error': _error_text(e.read().decode('utf-8', 'replace'))}
    except (urllib.error.URLError, TimeoutError) as e:
        raise FalError(f'fal.ai ist nicht erreichbar: {getattr(e, "reason", e)}') from None


def queue_url_ok(url):
    """Nur https://queue.fal.run bekommt den Schlüssel; Status- und Ergebnis-URLs aus der Antwort werden darauf geprüft."""
    u = urllib.parse.urlparse(str(url or ''))
    return u.scheme == 'https' and u.hostname == 'queue.fal.run' and '/requests/' in u.path


def submit(model, body, key):
    """Auftrag senden → {request_id, status_url?, response_url?}. Abgelehnt (z. B. content_policy_violation) oder Fehler: FalError,
    nie automatisch wiederholen. URLs aus der Antwort, die nicht auf https://queue.fal.run zeigen, werden verworfen (dann gebaut)."""
    status, data = call(f'{BASE}/{model.strip("/")}', body, key)
    if status >= 300 or not data.get('request_id'):
        raise FalError(f'fal.ai hat den Auftrag nicht angenommen (HTTP {status}): {str(data.get("error") or data)[:500]}', status=status)
    out = {'request_id': str(data['request_id'])}
    for name in ('status_url', 'response_url'):
        if queue_url_ok(data.get(name)):
            out[name] = str(data[name])
    return out


def _urls(model, request_id, urls=None):
    urls = urls or {}
    base = f'{BASE}/{app_of(model)}/requests/{request_id}'
    status = urls.get('status_url') if queue_url_ok(urls.get('status_url')) else base + '/status'
    response = urls.get('response_url') if queue_url_ok(urls.get('response_url')) else base
    return status, response


def _failed(data):
    """Fehltext, wenn ein COMPLETED-Status einen Fehler meldet (`error`, `error_type`), sonst None."""
    if not isinstance(data, dict) or not (data.get('error') or data.get('error_type')):
        return None
    err = data.get('error')
    text = err if isinstance(err, str) else (_error_text(json.dumps({'detail': err})) if err else 'Fehler')
    kind = f' [{data["error_type"]}]' if data.get('error_type') else ''
    return f'{text}{kind}'[:500]


def wait(model, request_id, key, timeout=1500, interval=5, sleep=time.sleep, clock=time.monotonic, urls=None):
    """Bis COMPLETED warten. Läuft die Frist ab, bleibt der Auftrag beim Anbieter; die request_id reicht zum späteren Abholen.
    COMPLETED mit Fehler: FalError mit Status 422 (endgültig, kein automatisches neues Senden)."""
    status_url, _ = _urls(model, request_id, urls)
    end = clock() + timeout
    while True:
        status, data = call(status_url, None, key)
        if data.get('status') == 'COMPLETED':
            failed = _failed(data)
            if failed:
                raise FalError(f'fal.ai meldet einen Fehlschlag: {failed}', status=FAILED)
            return
        if status >= 400 or data.get('status') not in ('IN_QUEUE', 'IN_PROGRESS'):
            raise FalError(f'Status {status}: {str(data.get("error") or data)[:500]}', status=status if status >= 400 else None)
        if clock() >= end:
            raise FalError('Zeit abgelaufen: der Auftrag läuft bei fal.ai weiter und wird beim nächsten Lauf abgeholt.')
        sleep(interval)


def result(model, request_id, key, urls=None):
    _, response_url = _urls(model, request_id, urls)
    status, data = call(response_url, None, key)
    if status >= 300:
        raise FalError(f'Ergebnis nicht abrufbar (HTTP {status}): {str(data.get("error") or data)[:500]}', status=status)
    return data


def media_urls(data):
    """[(Art, URL)] aus dem Ergebnis: `video.url`, `images[].url`, `image.url`, `audio.url`."""
    out = []
    for key, kind in (('video', 'video'), ('image', 'image'), ('audio', 'audio'), ('audio_file', 'audio')):
        v = data.get(key)
        if isinstance(v, dict) and v.get('url'):
            out.append((kind, v['url']))
    out += [('image', i['url']) for i in data.get('images') or [] if isinstance(i, dict) and i.get('url')]
    if not out:
        raise FalError('Kein Medium im Ergebnis (Felder: ' + ', '.join(sorted(data)[:8]) + ').')
    return out


def figure_payload(character, provider='fal', stage=None, kind=None):
    """Kennung einer Figur für einen Auftrag (#801): `{provider, name, kind, stage?, reference?}`.
    Fehlt die Angabe oder ist sie mehrdeutig, kommt ein FalError mit Klartext statt eines stillen Weglassens."""
    try:
        return figure_refs.payload(character, provider, stage, kind)
    except figure_refs.FigureRefError as e:
        raise FalError(str(e)) from None


def figure_prompt(prompt, characters, provider='fal', stages=None, kinds=None):
    """Prompt plus je Figur die aufgelöste Anbieter-Kennung (#801).

    `characters` sind Einträge aus `ghostwriter.yml`, `stages`/`kinds` ordnen je
    Figuren-ID eine Altersstufe bzw. Kennungsart zu.
    """
    lines = [str(prompt).rstrip()] if str(prompt or '').strip() else []
    for character in characters:
        cid = character.get('id')
        hit = figure_payload(character, provider, (stages or {}).get(cid), (kinds or {}).get(cid))
        detail = hit['kind'] + (f', Stufe {hit["stage"]}' if hit.get('stage') else '')
        ref = f', Referenz {hit["reference"]}' if hit.get('reference') else ''
        lines.append(f'{character.get("name") or cid}: {hit["name"]} ({detail}{ref})')
    return '\n'.join(lines)


def host_ok(url):
    u = urllib.parse.urlparse(url)
    if u.scheme != 'https':
        return False
    if u.hostname == BUCKET[0]:
        return u.path.startswith(BUCKET[1])
    return any(u.hostname == h or (u.hostname or '').endswith('.' + h) for h in ALLOWED_DOWNLOAD)


def download(url, dest):
    if not host_ok(url):
        raise FalError('Download nur von https://*.fal.media, fal.run bzw. der fal-Ablage (nicht: ' + (urllib.parse.urlparse(url).hostname or '?') + ').')
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(url, dest)   # noqa: S310 (Host oben geprüft)
    return dest


def api_key():
    key = os.environ.get('FAL_KEY', '')
    if not key:
        raise FalError('Kein Schlüssel: Secret FAL_KEY im Repository hinterlegen (docs/DIENSTE-NUTZEN.md, „API-Schlüssel als GitHub-Secret“).')
    return key
