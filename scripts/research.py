#!/usr/bin/env python3
"""Recherche mit Internet über den eingestellten Recherche-Anbieter (#462, Teil 1).

Aufruf:
  python scripts/research.py <buch> provider [--provider P] [--defaults datei]
  python scripts/research.py <buch> run --section <id> [--question Q] [--provider P] [--model M]
                                        [--defaults datei] [--budget-low] [--confirm-low-budget]
  python scripts/research.py <buch> process [--defaults datei] [--budget-low]

Nur Suche (#836, Stufe 1): Ist kein KI-Anbieter mit API eingestellt, aber `ai_providers.research.search_tools`
nennt `tavily`, sucht die Action nur (Tavily) und schreibt eine **Fundliste** statt einer Zusammenfassung:
`run-NNN.md` mit `mode: search_only` und `status: handover`, Treffer mit Auszügen unter „Quellen“, kein
KI-Text. Der Auftrag bleibt im Zustand `handover`; die Sitzung fasst die Treffer beim nächsten Einstieg zusammen
(nur diese Quellen) und schließt mit `jobs.py … complete` ab. Es läuft kein Agent in der Action. Ins Netz geht
nur eine kurze Suchanfrage aus Fragestellung bzw. Abschnittstitel und Ziel, nie Manuskripttext. Ohne Schlüssel
(Secret TAVILY_API_KEY) läuft Tavily nur nach ausdrücklichem Einschalten
(`ai_providers.research.search_options.tavily.keyless: true`); die Anfrage trägt dann den Kopf
`X-Tavily-Access-Mode: keyless` (Anbieterdoku, geprüft 2026-11-29).

Gratiskonto und Kontingent (#836, Stufe 2): `ai_providers.services.<id>.tier: free` bucht die Kosten mit 0 (`cost_status: free`, Tokens und
Suchen bleiben erfasst) und schickt **keinen Manuskript-Auszug** an den Anbieter; ohne Eintrag gilt `paid` wie bisher. Auch die Suche ohne
Schlüssel (Keyless) kostet 0. Erreicht ein Dienst sein Kontingent (HTTP 429, bei Tavily 432 = Monatskontingent), scheitert der Auftrag nicht:
`QuotaError` setzt `not_before` (`Retry-After`, sonst eine Stunde, mindestens 60 Sekunden; Monatskontingent bis zum Monatsersten) und `quota_wait`
im Auftrag, ohne `error`. Den Neustart übernimmt der tägliche Kontrolllauf (#481); höchstens ein neuer Versuch je Lauf und Auftrag, nach 24 Mal
Warten scheitert er. Abrechnungsprobleme (`insufficient_quota`) warten nicht.

Anbieter: `ai_providers.research.provider` des Buchs (ghostwriter.yml); ist dort keiner
gesetzt, der erste Dienst aus `available`, der in diesem Skript eine eingebaute Websuche
über die API hat und mit `access: api` eingetragen ist. Fehlt beides im Buch, gelten die
Einstellungen aus `--defaults` (ghostwriter.yml des Standard-Branchs einer Bibliothek).
Teil 1 kann: anthropic (Websuche „web_search“), openai (Responses-API mit „web_search“),
google (Gemini mit „Grounding with Google Search“). Andere Anbieter melden einen Hinweis.

Schlüssel: nur aus der Umgebungsvariable GHOSTWRITER_RESEARCH_KEY. Die Action setzt sie
aus dem Secret, dessen Name `provider` ausgibt (`ai_providers.services.<id>.api_key_secret`,
sonst `api_key_secret` aus providers.yml). Der Wert erscheint nie in Ausgaben.

Ergebnis je Lauf:
- `<kapitel>/research/<abschnitt>/run-NNN.md` (Kopf wie templates/research-run.md, dazu
  `web_research: true`, `searches`, `sources`, Tokens, `cost`). Die Quellenliste kommt nur
  aus den Belegen der Websuche (Titel, URL, Abrufdatum), nie aus dem Text des Modells.
- Kosteneintrag in `<kapitel>/costs/<abschnitt>.yml` (`source: action_api`,
  `activity_type: research`, Tokens, Suchanfragen als `other_usage_quantity`). Betrag aus
  den Preisen in `ai_providers.services.<id>` (`price_input_per_mtok`,
  `price_output_per_mtok`, optional `price_per_1k_searches`), sonst `unavailable`.
- Abschnitt `planned` → `research`.

`process` ist der frühere Weg ohne Reihenfolge und ohne Speichern je Auftrag; die Action
nutzt seit #480 die Hintergrund-Warteschlange `scripts/jobs.py`. `process` bearbeitet Aufträge `<kapitel>/research/<abschnitt>/request-NNN.yml` (aus der
Claude-Web-App): Erfolg löscht den Auftrag (und ältere fehlgeschlagene Aufträge desselben
Abschnitts), ein Fehler bleibt mit `error` und `failed_at` im Auftrag stehen. Den Commit
macht die Action „Recherche“. Übernommen wird nur nach Bestätigung.
"""
import argparse
import datetime
import email.utils
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import yaml

import model_defaults
import pricing
import search_tools

ROOT = Path(__file__).resolve().parent.parent
KEY_ENV = 'GHOSTWRITER_RESEARCH_KEY'
SECRET_RE = re.compile(r'^[A-Z][A-Z0-9_]*_API_KEY$')
REQUEST_RE = re.compile(r'^request-(\d{3,})\.yml$')
RUN_RE = re.compile(r'^run-(\d{3,})\.md$')
TIMEOUT = 300
MAX_SEARCHES = 5
MAX_MANUSCRIPT = 6000
MAX_QUERY = 400         # Zeichen der Suchanfrage an einen Suchdienst (#836)
MAX_HITS = 8            # Treffer je Suche
MAX_SNIPPET = 600       # Zeichen je Auszug in der Fundliste
MAX_PRIOR = 6000        # Vorwissen aus früheren Recherchen je Auftrag (#478), wie das Manuskript
PRIOR_PER_RUN = 1800
PRIOR_CHAPTER = 1500    # davon höchstens für andere Abschnitte desselben Kapitels

# Anbieter mit eingebauter Websuche über die API (Teil 1 und Teil 2 von #462; Angaben am 26.11.2026 auf den Anbieterseiten geprüft).
PROVIDERS = {
    'perplexity': {'model': 'perplexity/sonar', 'label': 'Perplexity'},      # Agent API; die Sonar-Schnittstelle über Chat Completions ist abgekündigt
    'xai': {'model': 'grok-4.3', 'label': 'xAI (Grok)'},                       # Responses API mit web_search
    'openrouter': {'model': 'openai/gpt-5.6-luna', 'label': 'OpenRouter'},     # Responses API mit openrouter:web_search
    'anthropic': {'model': 'claude-sonnet-5-5', 'label': 'Anthropic'},
    'openai': {'model': 'gpt-6.1-terra', 'label': 'OpenAI'},
    'google': {'model': 'gemini-3.8-flash', 'label': 'Google Gemini'},
}
# #554: Die Vorgaben stehen in providers.yml (`model_defaults`); die Werte oben sind nur der Rückfall.
for _pid, _p in PROVIDERS.items():
    _p['model'] = model_defaults.default_model(_pid, 'research', _p['model'])

# Suchdienste ohne eigene KI (#836): liefern Treffer, keinen Text. Nur für den Weg „Fundliste“ (mode search_only).
SEARCH_TOOLS = {
    # 432 = Plan-Limit erreicht (Monatskontingent der Credits, docs.tavily.com, geprüft 2026-11-29): warten bis zum nächsten Monat
    'tavily': {'label': 'Tavily', 'secret': 'TAVILY_API_KEY', 'url': 'https://api.tavily.com/search', 'monthly_codes': (432,)},
}

HEADINGS = ['Fragestellung und Suchumfang', 'Rechercheergebnisse', 'Quellen', 'Widersprüche und Unsicherheiten',
            'Offene Fragen', 'Relevanz für den Abschnitt']

# KI-Aufträge an einer markierten Textstelle (#1051, #1969): Die Frage der App beginnt mit diesem Kennzeichen und trägt
# die Fundstelle und das ALT/NEU/BEFUND-Format. Sie brauchen keine Recherche-Überschriften und keine Quellen, sondern
# den Vorschlag im vorgegebenen Format; die Kosten werden wie bei jeder Recherche erfasst.
KI_TEXT_KINDS = {'rewrite': 'Umformulieren', 'describe': 'Beschreiben', 'expand': 'Ausbauen', 'check': 'Prüfen'}
KI_TEXT_QUESTION = re.compile(r'^\[KI-Textstelle:\s*([a-z]+)\]')


def ki_text_kind(question):
    """Art des Auftrags an einer markierten Textstelle oder '' für eine gewöhnliche Recherche."""
    m = KI_TEXT_QUESTION.match((question or '').strip())
    kind = m.group(1).lower() if m else ''
    return kind if kind in KI_TEXT_KINDS else ''


class ResearchError(Exception):
    pass


class QuotaError(ResearchError):
    """Kontingent oder Anfragelimit erreicht (HTTP 429, bei Tavily auch 432, #836): der Auftrag wartet statt zu scheitern.
    `retry_after` in Sekunden (Kopf Retry-After), `monthly`: erst im nächsten Monat wieder frei."""

    def __init__(self, message, service='', retry_after=None, monthly=False):
        super().__init__(message)
        self.service, self.retry_after, self.monthly = service, retry_after, monthly


QUOTA_WAIT = 3600            # Wartezeit ohne Retry-After
QUOTA_MIN_WAIT = 60          # nie sofort wiederholen: höchstens ein neuer Versuch je Lauf und Auftrag
QUOTA_MAX_WAIT = 7 * 86400
QUOTA_MAX_TRIES = 24         # danach gilt der Auftrag als fehlgeschlagen (Actions-Minuten, #787)
BILLING = re.compile(r'insufficient_quota|billing|credit balance|payment required', re.I)   # Abrechnungsproblem: nicht warten


def retry_after_seconds(value):
    """Kopf Retry-After (Sekunden oder HTTP-Datum) in Sekunden, sonst None."""
    value = (value or '').strip()
    if not value:
        return None
    if value.isdigit():
        return int(value)
    try:
        when = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=datetime.timezone.utc)
    return max(0, int((when - datetime.datetime.now(datetime.timezone.utc)).total_seconds()))


def quota_fields(err, now=None, previous=None):
    """Felder für einen wartenden Auftrag nach einem QuotaError (#836): `not_before` und `quota_wait`. Der Auftrag trägt kein
    `error`. None, wenn er schon QUOTA_MAX_TRIES Mal gewartet hat (dann scheitert er mit der Meldung)."""
    now = (now or datetime.datetime.now(datetime.timezone.utc)).replace(microsecond=0)
    tries = int(((previous or {}).get('quota_wait') or {}).get('tries') or 0) + 1
    if tries > QUOTA_MAX_TRIES:
        return None
    if err.monthly:
        first = (now.replace(day=1, hour=0, minute=0, second=0) + datetime.timedelta(days=32)).replace(day=1)
        until = first
    else:
        secs = QUOTA_WAIT if err.retry_after is None else err.retry_after
        until = now + datetime.timedelta(seconds=min(max(secs, QUOTA_MIN_WAIT), QUOTA_MAX_WAIT))
    return {'not_before': until.isoformat(),
            'quota_wait': {'service': err.service, 'since': now.isoformat(), 'until': until.isoformat(),
                           'monthly': bool(err.monthly), 'tries': tries, 'reason': str(err)[:300]}}


# ---------- Einstellungen ----------

def read_yaml(path):
    try:
        return yaml.safe_load(Path(path).read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError):
        return {}


def catalog():
    data = read_yaml(ROOT / 'providers.yml')
    return {p['id']: p for p in data.get('providers') or [] if isinstance(p, dict) and p.get('id')}


def _pick(ap, cat):
    """Anbieter-ID aus einem ai_providers-Block oder None."""
    wanted = ((ap.get('research') or {}).get('provider') or '').strip()
    if wanted:
        return wanted
    services = ap.get('services') or {}
    for pid in ap.get('available') or []:
        if pid in PROVIDERS and (services.get(pid) or {}).get('access') == 'api':
            return pid
    return None


def _tool_spec(tool):
    """Angaben zu einem Suchwerkzeug: eingebaut (`SEARCH_TOOLS`) oder als Adapter registriert (`search_tools`, #709) oder None."""
    spec = SEARCH_TOOLS.get(tool)
    adapter = search_tools.get(tool)
    if spec:
        return {'label': spec['label'], 'secret': spec['secret'], 'requires_key': True, 'adapter': adapter}
    if adapter:
        return {'label': adapter.label, 'secret': adapter.secret, 'requires_key': adapter.requires_key, 'adapter': adapter}
    return None


def search_tool(ap, src):
    """Suchdienste ohne KI für den Weg „Fundliste“ (#836, #709) aus einem ai_providers-Block oder None. Das Ergebnis beschreibt das
    erste unterstützte Werkzeug aus `research.search_tools` (wie bisher); `tools` listet **alle** unterstützten in der eingestellten
    Reihenfolge, die `run_search` der Reihe nach fragt. `keyless` nur nach ausdrücklichem Einschalten."""
    role = ap.get('research') or {}
    tools = []
    for tool in role.get('search_tools') or []:
        spec = _tool_spec(tool)
        if not spec or any(t['provider'] == tool for t in tools):
            continue
        service = (ap.get('services') or {}).get(tool) or {}
        secret = service.get('api_key_secret') or spec['secret']
        if spec['requires_key'] and not SECRET_RE.match(secret):
            raise ResearchError(f'Ungültiger Secret-Name {secret!r}: erlaubt sind Namen wie TAVILY_API_KEY '
                                '(Großbuchstaben, endet auf _API_KEY).')
        options = (role.get('search_options') or {}).get(tool) or {}
        tools.append({'provider': tool, 'model': '', 'secret': secret if spec['requires_key'] else '', 'name': spec['label'],
                      'service': service, 'from': src, 'mode': 'search_only', 'keyless': options.get('keyless') is True,
                      'requires_key': spec['requires_key'], 'options': options})
    if not tools:
        return None
    return dict(tools[0], tools=tools)


def resolve(base, defaults=None, provider=None, model=None):
    """{'provider', 'model', 'secret', 'name', 'service', 'from', 'mode'} oder ResearchError mit verständlicher Meldung.
    `mode` ist `ai` (Anbieter mit eigener Websuche) oder `search_only` (nur Suche, Fundliste, #836)."""
    cat = catalog()
    book = (read_yaml(Path(base) / 'ghostwriter.yml').get('ai_providers') or {})
    lib = (read_yaml(defaults).get('ai_providers') or {}) if defaults else {}
    src, ap = 'buch', book
    pid = (provider or '').strip() or _pick(book, cat)
    if not pid and lib:
        pid, src, ap = _pick(lib, cat), 'bibliothek', lib
    if not pid or pid == 'chat':
        found = search_tool(book, 'buch') or (search_tool(lib, 'bibliothek') if lib else None)
        if found:
            return found
        raise ResearchError('Für die Recherche ist kein Anbieter mit API eingestellt. Im Formular „KI-Dienste“ '
                            'bei „Recherche“ einen Anbieter wählen und seinen API-Schlüssel als GitHub-Secret '
                            'hinterlegen; ohne Anbieter wird im Chat recherchiert.')
    info = cat.get(pid)
    if not info:
        raise ResearchError(f'Unbekannter Anbieter {pid!r} (nicht in providers.yml).')
    name = info.get('name') or pid
    if pid not in PROVIDERS:
        if 'api' not in (info.get('access') or []):
            raise ResearchError(f'{name} gibt es nur als Chat-App: Recherche dort im Chat machen.')
        raise ResearchError(f'{name} kann in der Action „Recherche“ noch nicht recherchieren. Möglich sind '
                            + ', '.join(p['label'] for p in PROVIDERS.values()) + '.')
    service = (ap.get('services') or {}).get(pid) or {}
    secret = service.get('api_key_secret') or info.get('api_key_secret') or ''
    if not SECRET_RE.match(secret):
        raise ResearchError(f'Ungültiger Secret-Name {secret!r}: erlaubt sind Namen wie GEMINI_API_KEY '
                            '(Großbuchstaben, endet auf _API_KEY).')
    role = ap.get('research') or {}
    smodel = service.get('model') or ''
    use = (model or '').strip() or (role.get('model') or '').strip() or ('' if 'image' in smodel else smodel) \
        or PROVIDERS[pid]['model']
    return {'provider': pid, 'model': use, 'secret': secret, 'name': name, 'service': service, 'from': src, 'mode': 'ai'}


# ---------- Buch ----------

def load_config(base):
    config = read_yaml(Path(base) / 'ghostwriter.yml')
    if not (config.get('structure') or {}).get('chapters'):
        raise ResearchError('ghostwriter.yml hat keine Gliederung.')
    return config


def find_section(base, config, section_id):
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        for si, sec in enumerate(ch.get('sections') or [], start=1):
            if sec.get('id') == section_id:
                path = Path(base) / sec['path'] if sec.get('path') else None
                if not path or not path.is_file():
                    raise ResearchError(f'Abschnittsdatei für {section_id} fehlt.')
                return ch, sec, path, f'{ci}.{si}'
    raise ResearchError(f'Abschnitt {section_id} steht nicht in der Gliederung.')


def split_front(text):
    m = re.match(r'^---\n(.*?)\n---\n?', text, re.S)
    return (yaml.safe_load(m.group(1)) or {}, text[m.end():]) if m else ({}, text)


def block(body, heading):
    m = re.search(rf'(?m)^##\s+{re.escape(heading)}\s*$\n(.*?)(?=^##\s|\Z)', body, re.S)
    return m.group(1).strip() if m else ''


def next_number(folder, pattern):
    nums = [int(m.group(1)) for p in folder.glob('*') if (m := pattern.match(p.name))] if folder.is_dir() else []
    return max(nums, default=0) + 1


# ---------- Anfrage ----------

def _run_summary(path):
    """Kurzfassung eines Rechercheeintrags: Ergebnisse, Widersprüche, offene Fragen (ohne Quellenliste), gekürzt."""
    try:
        head, body = split_front(path.read_text(encoding='utf-8'))
    except OSError:
        return ''
    if head.get('status') == 'handover':   # #836: Fundliste noch nicht zusammengefasst, nichts als Vorwissen
        return ''
    parts = []
    for heading, label in (('Rechercheergebnisse', ''), ('Widersprüche und Unsicherheiten', 'Widersprüche: '),
                           ('Offene Fragen', 'Offene Fragen: ')):
        t = re.sub(r'\s+', ' ', block(body, heading)).strip()
        if t and t not in ('-', '–', 'Keine.', 'Keine'):
            parts.append(label + t)
    if not parts:
        return ''
    text = ' '.join(parts)
    text = text[:PRIOR_PER_RUN].rstrip() + (' …' if len(text) > PRIOR_PER_RUN else '')
    return f'{path.stem} ({head.get("date", "")}): {text}'


def prior_knowledge(base, ch, sec, limit=MAX_PRIOR):
    """Vorwissen (#478): bereits erledigte Recherchen desselben Abschnitts, dazu gekürzt die anderen Abschnitte des Kapitels
    (höchstens PRIOR_CHAPTER Zeichen, nur was vom Platz übrig bleibt). Je Gruppe die neuesten zuerst, zusammen höchstens
    `limit` Zeichen; ausgegeben werden ältere zuerst. Gibt Text oder '' zurück."""
    chapter = Path(base) / ch['path'] / 'research'
    own = chapter / sec['id']

    def lines(paths):
        return [(p, line) for p in paths if (line := _run_summary(p))]

    def take(items, cap):
        chosen, used = [], 0
        for path, line in items:   # neueste zuerst; zu lange überspringen, ältere kürzere dürfen noch passen
            if used + len(line) <= cap:
                chosen.append((path, line))
                used += len(line)
        return chosen, used

    own_runs = sorted((p for p in own.glob('run-*.md') if RUN_RE.match(p.name)), reverse=True) if own.is_dir() else []
    other_runs = sorted((p for d in chapter.glob('*') if d.is_dir() and d.name != sec['id'] for p in d.glob('run-*.md')
                         if RUN_RE.match(p.name)), key=lambda p: (p.stem, str(p)), reverse=True) if chapter.is_dir() else []
    mine, used = take(lines(own_runs), limit)
    others, _ = take(lines(other_runs), min(PRIOR_CHAPTER, limit - used))
    out = ['[anderer Abschnitt] ' + line for _, line in sorted(others, key=lambda c: (c[0].stem, str(c[0])))]
    out += [line for _, line in sorted(mine, key=lambda c: c[0].stem)]
    return '\n'.join(out)


def ki_text_prompts(en, question):
    """System- und Nutzertext für einen Auftrag an einer markierten Textstelle (#1051, #1969)."""
    system = ('Du bearbeitest genau eine markierte Textstelle in einem Buchmanuskript. Antworte auf '
              + ('Englisch' if en else 'Deutsch')
              + ' und nur im vorgegebenen Format. Ändere ausschließlich die markierte Stelle, nie die Umgebung, und '
              'erfinde keine Figurenfakten, Orte, Namen, Zahlen oder Quellen; was der Text nicht hergibt, bleibt offen. '
              'Vermeide KI-typische Muster: ankündigende Schlusssätze, zusammenfassende Formeln, Dreierreihen von '
              'Adjektiven, erklärende Moral am Absatzende, Floskeln.')
    return system, question.strip()


def prompts(config, ch, sec, text, number, question=None, prior='', manuscript=True):
    p = config.get('project') or {}
    en = str(p.get('language') or 'de').lower().startswith('en')
    if ki_text_kind(question):
        return ki_text_prompts(en, question)
    _, body = split_front(text)
    goal, summary = block(body, 'Ziel des Abschnitts'), block(body, 'Kurzbeschreibung')
    ms = block(body, 'Manuskript')[:MAX_MANUSCRIPT] if manuscript else ''   # Gratiskonto: kein Manuskript-Auszug (#836)
    heads = [h for h in HEADINGS if h != 'Quellen']
    system = ('Du recherchierst für ein Buchprojekt im Internet. Antworte auf ' + ('Englisch' if en else 'Deutsch')
              + '. Stütze jede Tatsache auf Suchergebnisse; was du nicht belegen kannst, kennzeichne ausdrücklich als '
              'unbelegt. Erfinde keine Quellen, Zitate, Zahlen oder Namen. Nenne im Text keine URLs und keine '
              'Quellenliste – die Quellen übernimmt GhostWriter aus den Belegen der Suche. Gliedere die Antwort '
              'in genau diese Überschriften der Ebene 2: ' + ', '.join(f'„## {h}“' for h in heads) + '. '
              'Davor höchstens zwei Sätze Zusammenfassung. Kein ganzer Buchtext, keine Formulierungen fürs Manuskript.')
    lines = [f'Buch: {p.get("title") or p.get("working_title") or ""}', f'Buchtyp: {p.get("book_type") or ""}',
             f'Zielgruppe: {p.get("target_audience") or ""}', f'Beschreibung: {p.get("description") or ""}',
             f'Kapitel: {ch.get("title") or ""}', f'Abschnitt {number}: {sec.get("title") or ""}',
             f'Ziel des Abschnitts: {goal or "offen"}', f'Kurzbeschreibung: {summary or "offen"}']
    user = '\n'.join(l for l in lines if not l.endswith(': ')) + '\n\n'
    user += f'Fragestellung: {question.strip()}\n' if (question or '').strip() else \
        'Fragestellung: Recherchiere die Fakten, Hintergründe und Zusammenhänge, die dieser Abschnitt braucht.\n'
    if ms and ms not in ('Offen.', '–'):
        user += f'\nBisheriges Manuskript (Auszug, nur zur Orientierung):\n{ms}\n'
    if prior:   # #478: schon Recherchiertes nicht wiederholen
        user += ('\nVorwissen aus früheren Recherchen (bereits erledigt). Bekanntes nicht wiederholen, Widersprüche dazu '
                 'ausdrücklich nennen, offene Fragen daraus aufgreifen:\n' + prior + '\n') if not en else \
                ('\nPrior knowledge from earlier research (already done). Do not repeat what is known, name any contradictions '
                 'explicitly, take up the open questions from it:\n' + prior + '\n')
    return system, user


def post_json(url, body, headers, provider='', model=''):
    req = urllib.request.Request(url, method='POST', data=json.dumps(body).encode('utf-8'),
                                 headers=dict(headers, **{'content-type': 'application/json'}))
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'replace')[:300]
        spec = PROVIDERS.get(provider) or SEARCH_TOOLS.get(provider) or {}
        adapter = search_tools.get(provider)
        label = spec.get('label') or (adapter.label if adapter else '') or provider or 'Der Anbieter'
        monthly = e.code in (spec.get('monthly_codes') or (adapter.monthly_codes if adapter else ()))
        if (e.code == 429 or monthly) and not BILLING.search(detail):   # #836: warten statt scheitern
            raise QuotaError(f'{label}: Kontingent oder Anfragelimit erreicht (HTTP {e.code}). Der Auftrag wartet und startet später '
                             f'von selbst neu. Meldung des Anbieters: {" ".join(detail.split())[:200]}', service=label,
                             retry_after=retry_after_seconds(e.headers.get('Retry-After') if e.headers else None),
                             monthly=monthly) from None
        raise ResearchError(model_defaults.classify_http_error(e.code, detail, label, model)) from None
    except (urllib.error.URLError, TimeoutError) as e:
        raise ResearchError(f'Der Anbieter ist nicht erreichbar: {getattr(e, "reason", e)}') from None


def _sources(pairs):
    out, seen = [], set()
    for title, url in pairs:
        if url and url not in seen:
            seen.add(url)
            out.append({'title': (title or '').strip() or url, 'url': url})
    return out


def call_anthropic(key, model, system, user):
    data = post_json('https://api.anthropic.com/v1/messages', {
        'model': model, 'max_tokens': 8000, 'system': system, 'messages': [{'role': 'user', 'content': user}],
        'tools': [{'type': 'web_search_20250305', 'name': 'web_search', 'max_uses': MAX_SEARCHES}]},
        {'x-api-key': key, 'anthropic-version': '2023-06-01'}, 'anthropic', model)
    text, cited, found = [], [], []
    for b in data.get('content') or []:
        if b.get('type') == 'text':
            text.append(b.get('text') or '')
            cited += [(c.get('title'), c.get('url')) for c in b.get('citations') or [] if c.get('url')]
        elif b.get('type') == 'web_search_tool_result' and isinstance(b.get('content'), list):
            found += [(c.get('title'), c.get('url')) for c in b['content'] if c.get('url')]
    u = data.get('usage') or {}
    return {'text': ''.join(text), 'sources': _sources(cited or found), 'input_tokens': u.get('input_tokens') or 0,
            'output_tokens': u.get('output_tokens') or 0,
            'searches': (u.get('server_tool_use') or {}).get('web_search_requests') or 0, 'request_id': data.get('id')}


def call_openai(key, model, system, user):
    data = post_json('https://api.openai.com/v1/responses', {
        'model': model, 'instructions': system, 'input': user, 'tools': [{'type': 'web_search'}]},
        {'authorization': f'Bearer {key}'}, 'openai', model)
    text, cited, searches = [], [], 0
    for item in data.get('output') or []:
        if item.get('type') == 'web_search_call':
            searches += 1
        elif item.get('type') == 'message':
            for c in item.get('content') or []:
                if c.get('type') == 'output_text':
                    text.append(c.get('text') or '')
                    cited += [(a.get('title'), a.get('url')) for a in c.get('annotations') or []
                              if a.get('type') == 'url_citation']
    u = data.get('usage') or {}
    return {'text': '\n'.join(text), 'sources': _sources(cited), 'input_tokens': u.get('input_tokens') or 0,
            'output_tokens': u.get('output_tokens') or 0, 'searches': searches, 'request_id': data.get('id')}


def _responses_result(data, searches=None):
    """Antwort einer Responses-API (xAI, OpenRouter): Text, url_citation-Quellen, Tokens, Zahl der Suchaufrufe."""
    text, cited, calls = [], [], 0
    for item in data.get('output') or []:
        if 'search' in str(item.get('type') or '') and item.get('type') != 'message':
            calls += 1
        elif item.get('type') == 'message':
            for c in item.get('content') or []:
                if c.get('type') == 'output_text':
                    text.append(c.get('text') or '')
                    cited += [(a.get('title'), a.get('url')) for a in c.get('annotations') or [] if a.get('type') == 'url_citation']
    u = data.get('usage') or {}
    return {'text': '\n'.join(text), 'sources': _sources(cited), 'input_tokens': u.get('input_tokens') or 0,
            'output_tokens': u.get('output_tokens') or 0, 'searches': searches if searches is not None else calls, 'request_id': data.get('id')}


def call_xai(key, model, system, user):
    """xAI: Websuche nur über die Responses API (Live Search über Chat Completions ist abgekündigt)."""
    data = post_json('https://api.x.ai/v1/responses', {
        'model': model, 'instructions': system, 'input': user, 'tools': [{'type': 'web_search'}]},
        {'authorization': f'Bearer {key}'}, 'xai', model)
    return _responses_result(data)


def call_openrouter(key, model, system, user):
    """OpenRouter: Server-Werkzeug openrouter:web_search über die Responses API (`:online` und das Plugin `web` sind abgekündigt)."""
    data = post_json('https://openrouter.ai/api/v1/responses', {
        'model': model, 'instructions': system, 'input': user,
        'tools': [{'type': 'openrouter:web_search', 'parameters': {'max_results': 5, 'max_total_results': 20}}]},
        {'authorization': f'Bearer {key}'}, 'openrouter', model)
    n = ((data.get('usage') or {}).get('server_tool_use_details') or {}).get('web_search_requests')
    return _responses_result(data, n)


def call_perplexity(key, model, system, user):
    """Perplexity: Agent API (POST /v1/agent). Quellen stehen im Eintrag `search_results`, der Text im Eintrag `message`."""
    data = post_json('https://api.perplexity.ai/v1/agent', {
        'model': model, 'instructions': system, 'input': user, 'tools': [{'type': 'web_search'}]},
        {'authorization': f'Bearer {key}'}, 'perplexity', model)
    text, found, cited = [], [], []
    for item in data.get('output') or []:
        if item.get('type') == 'search_results':
            found += [(r.get('title'), r.get('url')) for r in item.get('results') or [] if r.get('url')]
        elif item.get('type') == 'message':
            for c in item.get('content') or []:
                if c.get('type') == 'output_text':
                    text.append(c.get('text') or '')
                    cited += [(a.get('title'), a.get('url')) for a in c.get('annotations') or [] if a.get('url')]
    u = data.get('usage') or {}
    searches = ((u.get('tool_calls_details') or {}).get('search_web') or {}).get('invocation')
    return {'text': '\n'.join(text), 'sources': _sources(cited or found), 'input_tokens': u.get('input_tokens') or 0,
            'output_tokens': u.get('output_tokens') or 0,
            'searches': searches if searches is not None else sum(1 for i in data.get('output') or [] if i.get('type') == 'search_results'),
            'request_id': data.get('id')}


def call_google(key, model, system, user):
    data = post_json(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', {
        'systemInstruction': {'parts': [{'text': system}]}, 'contents': [{'role': 'user', 'parts': [{'text': user}]}],
        'tools': [{'google_search': {}}]}, {'x-goog-api-key': key}, 'google', model)
    cand = (data.get('candidates') or [{}])[0]
    text = ''.join(p.get('text') or '' for p in (cand.get('content') or {}).get('parts') or [])
    gm = cand.get('groundingMetadata') or {}
    chunks = [(c['web'].get('title'), c['web'].get('uri')) for c in gm.get('groundingChunks') or [] if c.get('web')]
    u = data.get('usageMetadata') or {}
    return {'text': text, 'sources': _sources(chunks), 'input_tokens': u.get('promptTokenCount') or 0,
            'output_tokens': (u.get('candidatesTokenCount') or 0) + (u.get('thoughtsTokenCount') or 0),
            'searches': len(gm.get('webSearchQueries') or []), 'request_id': data.get('responseId')}


CALLS = {'anthropic': call_anthropic, 'openai': call_openai, 'google': call_google, 'perplexity': call_perplexity, 'xai': call_xai,
         'openrouter': call_openrouter}

# ---------- Nur Suche (Fundliste, #836) ----------

def _clean(text, limit):
    text = re.sub(r'\s+', ' ', str(text or '')).strip()
    return text[:limit].rstrip() + (' …' if len(text) > limit else '')


def _iso_date(value):
    """Datum eines Treffers als JJJJ-MM-TT. Tavily nennt es im RFC-Format („Tue, 11 Mar 2025 17:00:00 GMT“); was sich nicht lesen lässt, bleibt unverändert."""
    text = re.sub(r'\s+', ' ', str(value or '')).strip()[:60]
    try:
        return email.utils.parsedate_to_datetime(text).date().isoformat() if text and not re.match(r'\d{4}-\d{2}-\d{2}', text) else text
    except (TypeError, ValueError):
        return text


def search_tavily(key, query, max_results=MAX_HITS):
    """Eine Suche bei Tavily. `key` leer = ohne Schlüssel (nur nach ausdrücklichem Einschalten, siehe `search_tool`).
    → {'results': [{title, url, snippet, date}], 'searches': 1, 'request_id'}; Treffer ohne Adresse entfallen, Dubletten auch."""
    # Anbieterdoku (docs.tavily.com, geprüft 2026-11-29): Schlüssel als Bearer-Token; ohne Schlüssel verlangt Tavily den Kopf
    # `X-Tavily-Access-Mode: keyless`. `published_date` liefert die Suche nur mit `include_published_date` (Beta).
    headers = {'authorization': f'Bearer {key}'} if key else {'x-tavily-access-mode': 'keyless'}
    data = post_json(SEARCH_TOOLS['tavily']['url'], {'query': query, 'max_results': max_results, 'search_depth': 'basic',
                                                     'include_published_date': True}, headers, 'tavily')
    out, seen = [], set()
    for r in data.get('results') or []:
        url = (r.get('url') or '').strip()
        if not url or url in seen:
            continue
        seen.add(url)
        out.append({'title': _clean(r.get('title'), 200) or url, 'url': url, 'snippet': _clean(r.get('content'), MAX_SNIPPET),
                    'date': _iso_date(r.get('published_date'))})
    return {'results': out, 'searches': 1, 'request_id': data.get('request_id')}


def _tavily_adapter(key, query, max_results, options):
    res = search_tavily(key, query, max_results)
    return {'results': res['results'], 'searches': res['searches'], 'request_id': res.get('request_id')}


# Tavily als erster Adapter über den Vertrag (#709, K1); `search_tavily()` und `SEARCH_TOOLS` bleiben unverändert nutzbar.
search_tools.register(search_tools.Adapter(
    id='tavily', label=SEARCH_TOOLS['tavily']['label'], fn=_tavily_adapter, hosts=('api.tavily.com',),
    requires_key=True, secret=SEARCH_TOOLS['tavily']['secret'],
    keyless=True, monthly_codes=SEARCH_TOOLS['tavily']['monthly_codes'],
    terms={'source': 'https://docs.tavily.com', 'checked_at': '2026-11-29'}), replace=True)
import search_ris  # noqa: E402,F401  – trägt den Adapter `ris` ein (#709, K3)
import search_wiki  # noqa: E402,F401  – trägt die Adapter `wikipedia` und `wikidata` ein (#709, K2); die Adapter laden `research` erst bei Gebrauch


def search_query(sec, goal='', question=None):
    """Kurze Suchanfrage für einen Suchdienst (#836, Entscheidung Peter 29.11.2026): die Fragestellung, sonst Abschnittstitel und
    Ziel des Abschnitts. Nie Manuskript, Buchbeschreibung oder Vorwissen."""
    text = (question or '').strip()
    if not text:
        text = ' – '.join(p for p in (str(sec.get('title') or '').strip(), goal or '') if p)
    return _clean(text, MAX_QUERY)


def hit_line(h, today, en=False, show_origin=False):
    """Eine Quellenzeile der Fundliste im Format der KI-Läufe, darunter der Auszug. Lizenz und Namensnennung stehen nur, wo der
    Adapter sie liefert (#709); bei `restricted` (Text aus anderen Büchern) der Vermerk zur Übernahme (Grundregel #307)."""
    line = (f'- [{h["title"]}]({h["url"]}) – {"retrieved" if en else "abgerufen am"} {today}'
            + (f' ({"published" if en else "veröffentlicht"} {h["date"]})' if h.get('date') else ''))
    adapter = search_tools.get(h.get('origin') or '')
    extra = []
    if show_origin and h.get('origin'):
        extra.append(f'{"via" if en else "über"} {adapter.label if adapter else h["origin"]}')
    if h.get('license'):
        extra.append(f'{"license" if en else "Lizenz"}: {h["license"]}')
    if h.get('attribution'):
        extra.append(f'{"attribution" if en else "Namensnennung"}: {h["attribution"]}')
    if h.get('version_date'):
        extra.append(f'{"version" if en else "Stand"}: {h["version_date"]}')
    if extra:
        line += ' – ' + ', '.join(extra)
    if adapter and adapter.restricted:
        line += f'\n  > {"Knowledge only; quote verbatim only as a marked quotation with source" if en else search_tools.RESTRICTED_NOTE}'
    if h.get('snippet'):
        line += f'\n  > {"Excerpt" if en else "Auszug"}: {h["snippet"]}'
    return line


def adapter_notice(runs, en=False):
    """Hinweis auf Suchwerkzeuge, die nicht geliefert haben (wartend oder fehlgeschlagen), sonst ''."""
    parts = []
    for aid, run in (runs or {}).items():
        if run['status'] == search_tools.OK:
            continue
        adapter = search_tools.get(aid)
        label = adapter.label if adapter else aid
        state = ('waiting for quota' if en else 'wartet auf Kontingent') if run['status'] == search_tools.WAITING \
            else ('failed' if en else 'fehlgeschlagen')
        parts.append(f'{label} {state}' + (f' ({run["message"]})' if run.get('message') else ''))
    if not parts:
        return ''
    return ('Not all search tools delivered: ' if en else 'Nicht alle Suchwerkzeuge haben geliefert: ') + '; '.join(parts) + '.'


def fundliste(meta, query, hits, today, number, name, en=False, runs=None):
    """Lauf-Datei mit Fundliste: gleiche Überschriften wie ein Rechercheergebnis, aber ohne Zusammenfassung; die Sitzung fasst
    zusammen. Die Quellenzeile hat das Format der KI-Läufe, darunter steht der Auszug."""
    note = ('Aus den Belegen der Suche. Inhalt und Belegstelle vor der Verwendung prüfen.' if not en else
            'From the search evidence. Check content and passage before use.')
    multi = len(runs or {}) > 1
    if hits:
        lst = '\n'.join(hit_line(h, today, en, show_origin=multi) for h in hits)
        sources = f'{note}\n\n{lst}'
    else:
        sources = 'Die Suche hat keine Treffer geliefert. Die Sitzung soll das so melden und nichts ergänzen.'
    intro = (f'> Fundliste über {name} in der Action „Recherche“: {meta["searches"]} Suchanfrage, {len(hits)} Treffer, ohne '
             'KI-Zusammenfassung. Die Sitzung fasst die Treffer beim nächsten Einstieg zusammen. Angaben vor der Verwendung prüfen.')
    notice = adapter_notice(runs, en)
    if notice:
        intro += f'\n>\n> {notice}'
    todo = 'Noch nicht zusammengefasst.'
    return ('---\n' + yaml.safe_dump(meta, allow_unicode=True, sort_keys=False) + '---\n\n'
            + f'# Recherchelauf {number}\n\n{intro}\n\n'
            + f'## Fragestellung und Suchumfang\n\nSuchanfrage: {query}\n\n'
            + f'## Rechercheergebnisse\n\n{todo} Die Sitzung fasst die Treffer unter „Quellen“ zusammen, nennt nur, was dort steht, '
              'und erfindet keine Quellen. Danach steht im Kopf `status: completed`.\n\n'
            + f'## Quellen\n\n{sources}\n\n'
            + '## Widersprüche und Unsicherheiten\n\n–\n\n## Offene Fragen\n\n–\n\n## Relevanz für den Abschnitt\n\n–\n')


def handover_note(head, now=None):
    """Eintrag `handover` im Auftrag einer Fundliste: sagt der Sitzung, was zu tun ist."""
    now = now or datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    return {'prepared_at': now.isoformat(), 'mode': 'search_only',
            'run': head['path'], 'sources': head['sources'],
            'note': 'Fundliste bereit: ' + head['path'] + '. Die Treffer unter „Quellen“ zusammenfassen (nur diese Quellen, nichts erfinden), '
                    'die Abschnitte der Laufdatei füllen und im Kopf status: completed setzen; danach '
                    '`jobs.py . complete --request <auftrag>`.'}


# Gemini liefert Quellen als befristete Weiterleitungen (vertexaisearch.cloud.google.com/grounding-api-redirect/…)
# und als Titel nur die Domain. In der Action werden sie zur echten Adresse und zum Seitentitel aufgelöst.
REDIRECT_HOSTS = ('vertexaisearch.cloud.google.com',)
RESOLVE_TIMEOUT = 10


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _title(url):
    try:
        req = urllib.request.Request(url, headers={'user-agent': 'Mozilla/5.0 (GhostWriter Recherche)'})
        with urllib.request.urlopen(req, timeout=RESOLVE_TIMEOUT) as r:
            if 'html' not in (r.headers.get('content-type') or ''):
                return ''
            raw = r.read(65536).decode(r.headers.get_content_charset() or 'utf-8', 'replace')
        m = re.search(r'(?is)<title[^>]*>(.*?)</title>', raw)
        import html
        return re.sub(r'\s+', ' ', html.unescape(m.group(1))).strip()[:200] if m else ''
    except Exception:
        return ''


def resolve_source(src):
    """Weiterleitung auflösen (Location-Kopf, ohne ihr zu folgen) und Seitentitel holen; Fehler lassen die Quelle unverändert."""
    url = src['url']
    if urllib.parse.urlparse(url).hostname not in REDIRECT_HOSTS:
        return src
    try:
        opener = urllib.request.build_opener(_NoRedirect)
        target = None
        for method in ('HEAD', 'GET'):          # manche Weiterleitungen antworten nur auf GET
            req = urllib.request.Request(url, method=method, headers={'user-agent': 'Mozilla/5.0 (GhostWriter Recherche)'})
            try:
                opener.open(req, timeout=RESOLVE_TIMEOUT)
                return src
            except urllib.error.HTTPError as e:
                target = e.headers.get('location') if 300 <= e.code < 400 else None
            if target:
                break
        if not target or not target.startswith('http'):
            return src
        domain = src['title']
        title = _title(target)
        return {'title': f'{title} ({domain})' if title and domain and domain not in title else (title or domain or target),
                'url': target}
    except Exception:
        return src


def resolve_sources(sources):
    if not any(urllib.parse.urlparse(s['url']).hostname in REDIRECT_HOSTS for s in sources):
        return sources
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=8) as pool:
        out = list(pool.map(resolve_source, sources))
    return _sources([(s['title'], s['url']) for s in out])


# ---------- Ergebnis ----------

def strip_sources(text):
    """Eigene Quellenlisten und nackte URLs des Modells entfernen: Quellen kommen nur aus den Suchbelegen."""
    text = re.sub(r'(?ms)^##\s+Quellen\s*$.*?(?=^##\s|\Z)', '', text)
    return re.sub(r'\n{3,}', '\n\n', text).strip()


def with_sources(text, sources, today, en=False):
    if sources:
        lst = '\n'.join(f'- [{s["title"]}]({s["url"]}) – {"retrieved" if en else "abgerufen am"} {today}'
                        for s in sources)
        note = ('Aus den Belegen der Websuche. Inhalt und Belegstelle vor der Verwendung prüfen.' if not en else
                'From the web search evidence. Check content and passage before use.')
        part = f'## Quellen\n\n{note}\n\n{lst}\n'
    else:
        part = ('## Quellen\n\nDie Suche hat keine Belege geliefert. Die Angaben oben sind nicht belegt und vor der '
                'Verwendung zu prüfen.\n')
    m = re.search(r'(?m)^##\s+Widersprüche und Unsicherheiten\s*$', text)
    return (text[:m.start()] + part + '\n' + text[m.start():]) if m else (text.rstrip() + '\n\n' + part)


def price(service, tin, tout, searches):
    try:
        pin, pout = service.get('price_input_per_mtok'), service.get('price_output_per_mtok')
        if pin is None or pout is None:
            return None, False
        amount = tin / 1e6 * float(pin) + tout / 1e6 * float(pout)
        ps = service.get('price_per_1k_searches')
        if searches and ps is not None:
            amount += searches / 1000 * float(ps)
        return round(amount, 4), bool(searches and ps is None)
    except (TypeError, ValueError):
        return None, False


def set_status(text):
    return re.sub(r'(?m)\A(---\n(?:.*\n)*?)status:\s*planned\s*$', r'\1status: research', text, count=1)


def write_cost(base, ch, sec, entry):
    path = Path(base) / ch['path'] / 'costs' / f'{sec["id"]}.yml'
    path.parent.mkdir(parents=True, exist_ok=True)
    data = read_yaml(path) if path.is_file() else {}
    data = data or {'section_id': sec['id']}
    data['entries'] = (data.get('entries') or []) + [entry]
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=10**6), encoding='utf-8')
    return path


def api_key(provider, own_only=False):
    """Schlüssel für den Anbieter: GHOSTWRITER_RESEARCH_KEY_<ANBIETER> (je Auftrag kann der Anbieter
    wechseln, #480); nur wenn die Action keine Schlüssel je Anbieter setzt, der allgemeine. Mit `own_only` (Suchdienste, #836)
    nie der allgemeine: ein Schlüssel eines KI-Anbieters geht nie an einen anderen Dienst."""
    if own_only:
        return os.environ.get(f'{KEY_ENV}_{provider.upper()}', '')
    specific = {k: v for k, v in os.environ.items() if k.startswith(KEY_ENV + '_')}
    if specific:
        return specific.get(f'{KEY_ENV}_{provider.upper()}', '')
    return os.environ.get(KEY_ENV, '')


def is_free(cfg):
    """Gratiskonto (#836): `ai_providers.services.<id>.tier: free`."""
    return (cfg.get('service') or {}).get('tier') == 'free'


def run(base, section_id, question=None, provider=None, model=None, defaults=None, now=None, request=None):
    base = Path(base)
    cfg = resolve(base, defaults, provider, model)
    search_only = cfg['mode'] == 'search_only'
    key = api_key(cfg['provider'], own_only=search_only)
    single = len(cfg.get('tools') or [cfg]) == 1   # bei mehreren Werkzeugen meldet run_search den fehlenden Schlüssel je Werkzeug
    if not key and search_only and single and cfg.get('requires_key', True) and not cfg['keyless']:
        raise ResearchError(f'Für {cfg["name"]} fehlt der Schlüssel: Secret {cfg["secret"]} im Repository hinterlegen '
                            '(docs/DIENSTE-NUTZEN.md, „API-Schlüssel als GitHub-Secret“) oder die Suche ohne Schlüssel ausdrücklich '
                            f'einschalten (ai_providers.research.search_options.{cfg["provider"]}.keyless: true; im Gratisbetrieb dürfen '
                            'Anbieter Eingaben unter Umständen für eigene Zwecke nutzen, vorher ihre Bedingungen lesen).')
    if not key and not search_only:
        raise ResearchError(f'Kein Schlüssel: Secret {cfg["secret"]} im Repository hinterlegen '
                            '(docs/DIENSTE-NUTZEN.md, „API-Schlüssel als GitHub-Secret“).')
    config = load_config(base)
    ch, sec, spath, number = find_section(base, config, section_id)
    text = spath.read_text(encoding='utf-8')
    head, _ = split_front(text)
    if (head.get('approvals') or {}).get('section'):
        raise ResearchError(f'Abschnitt {number} ist abgeschlossen. Zum Recherchieren zuerst wieder öffnen.')
    if search_only:
        if ki_text_kind(question):
            raise ResearchError('Ein Auftrag an einer markierten Textstelle braucht einen KI-Anbieter mit Modell; der '
                                'eingestellte Suchdienst liefert nur Treffer. Bitte den Auftrag in der App über einen Dienst '
                                'starten oder im Chat ausführen.')
        return run_search(base, cfg, key, config, ch, sec, spath, number, text, question, now, request)
    free = is_free(cfg)
    system, user = prompts(config, ch, sec, text, number, question, prior_knowledge(base, ch, sec), manuscript=not free)
    res = CALLS[cfg['provider']](key, cfg['model'], system, user)
    res['sources'] = resolve_sources(res['sources'])
    body = strip_sources(res['text'])
    if not body:
        raise ResearchError('Der Anbieter hat keinen Text geliefert. Bitte später noch einmal versuchen.')
    now = now or datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    today = now.date().isoformat()
    en = str((config.get('project') or {}).get('language') or 'de').lower().startswith('en')
    folder = base / ch['path'] / 'research' / sec['id']
    folder.mkdir(parents=True, exist_ok=True)
    n = f'{next_number(folder, RUN_RE):03d}'
    amount, no_search_price = price(cfg['service'], res['input_tokens'], res['output_tokens'], res['searches'])
    wf = read_yaml(ROOT / 'workflow.yml')
    currency = (wf.get('cost_tracking') or {}).get('project_currency') or 'EUR'
    table_fields = None
    if free:   # Gratiskonto: Nutzung erfasst, Kosten 0 (#836)
        amount, no_search_price = 0.0, False
    elif amount is None:   # kein eigener Preis im Buch: Preistabelle in providers.yml und EZB-Kurs (#66); sonst bleibt der Betrag unbekannt
        est = pricing.estimate(cfg['provider'], cfg['model'], res['input_tokens'], res['output_tokens'], res['searches'])
        if est:
            table_fields = pricing.cost_fields(est, currency, today)
            amount, no_search_price = table_fields['cost_amount'], not est['search_priced']
    run_id = f'run-{n}'
    ki_text = ki_text_kind(question)
    meta = {'id': run_id, 'type': 'research', 'section_id': sec['id'], 'status': 'completed', 'date': today,
            'provider': cfg['provider'], 'model': cfg['model'], 'web_research': not ki_text, 'searches': res['searches'],
            'sources': len(res['sources']), 'input_tokens': res['input_tokens'], 'output_tokens': res['output_tokens'],
            'cost': amount}
    if request:
        meta['request'] = request
    if ki_text:
        # Auftrag an einer markierten Textstelle (#1969): Der Vorschlag im ALT/NEU/BEFUND-Format steht im Lauf, eine
        # Quellenliste gehört nicht dazu; übernommen wird er in der App nach Bestätigung.
        meta['ki_text'] = ki_text
        intro = (f'> KI-Auftrag „{KI_TEXT_KINDS[ki_text]}“ an einer markierten Textstelle über {cfg["name"]} '
                 f'({cfg["model"]}) in der Action. Der Vorschlag wird nicht von selbst übernommen.')
        md = ('---\n' + yaml.safe_dump(meta, allow_unicode=True, sort_keys=False) + '---\n\n'
              + f'# KI-Auftrag an einer Textstelle ({KI_TEXT_KINDS[ki_text]})\n\n{intro}\n\n' + body.rstrip() + '\n')
    else:
        intro = (f'> Recherche mit Internet über {cfg["name"]} ({cfg["model"]}) in der Action „Recherche“: '
                 f'{res["searches"]} Suchanfragen, {len(res["sources"])} Quellen. Angaben vor der Verwendung prüfen.')
        md = ('---\n' + yaml.safe_dump(meta, allow_unicode=True, sort_keys=False) + '---\n\n'
              + f'# Recherchelauf {n}\n\n{intro}\n\n' + with_sources(body, res['sources'], today, en).rstrip() + '\n')
    (folder / f'{run_id}.md').write_text(md, encoding='utf-8')
    note = f'Recherche mit Internet ({res["searches"]} Suchanfragen)' + (', Gratiskonto' if free else ', ohne Suchkosten' if no_search_price else '')
    entry = {'activity_id': f'act-research-{sec["id"]}-{run_id}', 'occurred_at': now.isoformat(),
             'source': 'action_api', 'run_id': f'research/{sec["id"]}/{run_id}', 'provider': cfg['provider'],
             'model': cfg['model'], 'activity_type': 'research', 'section_id': sec['id'],
             'currency': currency,
             'cost_amount': amount, 'cost_status': 'free' if free else 'estimated' if amount is not None else 'unavailable',
             'input_tokens': res['input_tokens'], 'output_tokens': res['output_tokens'],
             'other_usage_quantity': res['searches'], 'note': note}
    if table_fields:
        entry.update(table_fields)
    if res.get('request_id'):
        entry['request_id'] = str(res['request_id'])[:200]
    write_cost(base, ch, sec, entry)
    # Ein Auftrag an einer Textstelle ändert das Manuskript nicht, also auch nicht den Status des Abschnitts.
    new = text if ki_text else set_status(text)
    if new != text:
        spath.write_text(new, encoding='utf-8')
    return dict(meta, number=number, path=str((folder / f'{run_id}.md').relative_to(base)), name=cfg['name'])


def _search_entries(tools, lang=''):
    """Werkzeuge mit Schlüssel für `search_tools.search_all` und Läufe für die, die nicht starten können (Schlüssel fehlt)."""
    entries, skipped = [], {}
    for tool in tools:
        adapter = search_tools.get(tool['provider'])
        if adapter is None:
            skipped[tool['provider']] = {'status': search_tools.FAILED, 'hits': [], 'searches': 0, 'request_id': None, 'retry_after': None,
                                         'monthly': False, 'message': 'Kein Adapter eingetragen.', 'exc': None}
            continue
        requires = tool.get('requires_key', True)
        key = api_key(tool['provider'], own_only=True) if requires else ''
        if requires and not key and not tool['keyless']:
            skipped[tool['provider']] = {'status': search_tools.FAILED, 'hits': [], 'searches': 0, 'request_id': None, 'retry_after': None,
                                         'monthly': False, 'exc': None,
                                         'message': f'Schlüssel fehlt: Secret {tool["secret"]} hinterlegen oder keyless einschalten'}
            continue
        entries.append({'adapter': adapter, 'key': key, 'tool': tool,
                        'options': dict({'lang': lang} if lang else {}, **(tool.get('options') or {}))})   # Vorgabe: Buchsprache
    return entries, skipped


def run_search(base, cfg, key, config, ch, sec, spath, number, text, question, now, request):
    """Weg „Fundliste“ (#836, #709): mit allen eingestellten Suchwerkzeugen suchen, Treffer in `run-NNN.md` festhalten, Kosten je
    Werkzeug buchen, nicht zusammenfassen. Der Abschnitt geht wie bei jeder Recherche von `planned` auf `research`; die Pflicht zur
    Websuche ist damit erfüllt, die spätere Zusammenfassung stützt sich nur auf diese Quellen. Liefert mindestens ein Werkzeug,
    steht der Lauf mit Hinweis auf die übrigen; warten oder scheitern alle, gilt der Auftrag wie bisher (warten bzw. Fehler)."""
    _, body = split_front(text)
    query = search_query(sec, block(body, 'Ziel des Abschnitts'), question)
    copied = search_tools.copied_phrase(query, block(body, 'Manuskript'))
    if copied:
        raise ResearchError(f'Die Suchanfrage enthält Manuskripttext („{copied[:60]} …“). Manuskript geht nie ins Netz: die '
                            'Fragestellung kürzer und in eigenen Worten fassen.')
    tools = cfg.get('tools') or [dict(cfg, requires_key=True, options={})]
    entries, runs = _search_entries(tools, str((config.get('project') or {}).get('language') or 'de').lower()[:2])
    res = search_tools.search_all(entries, query, MAX_HITS, waiting=(QuotaError,))
    runs = dict({t['provider']: runs[t['provider']] for t in tools if t['provider'] in runs}, **res['runs'])
    runs = {t['provider']: runs[t['provider']] for t in tools if t['provider'] in runs}   # Reihenfolge der Einstellung
    if not any(r['status'] == search_tools.OK for r in runs.values()):
        if len(runs) == 1:
            only = next(iter(runs.values()))
            if only.get('exc') is not None:
                raise only['exc']
        waiting = [r['exc'] for r in runs.values() if r['status'] == search_tools.WAITING and r.get('exc') is not None]
        if waiting:
            raise waiting[0]
        raise ResearchError('Keines der Suchwerkzeuge hat geliefert: ' + '; '.join(
            f'{(search_tools.get(a).label if search_tools.get(a) else a)}: {r["message"]}' for a, r in runs.items()))
    hits = res['hits']
    now = now or datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    today = now.date().isoformat()
    en = str((config.get('project') or {}).get('language') or 'de').lower().startswith('en')
    folder = Path(base) / ch['path'] / 'research' / sec['id']
    folder.mkdir(parents=True, exist_ok=True)
    n = f'{next_number(folder, RUN_RE):03d}'
    run_id = f'run-{n}'
    wf = read_yaml(ROOT / 'workflow.yml')
    currency = (wf.get('cost_tracking') or {}).get('project_currency') or 'EUR'
    first_ok = next(t for t in tools if runs.get(t['provider'], {}).get('status') == search_tools.OK)
    names = ', '.join(t['name'] for t in tools if t['provider'] in runs and runs[t['provider']]['status'] == search_tools.OK)
    amounts = {}
    for tool in tools:
        run_ = runs.get(tool['provider'])
        if not run_ or not run_['searches']:
            continue
        tkey = api_key(tool['provider'], own_only=True) if tool.get('requires_key', True) else ''
        free = is_free(tool) or not tkey   # Gratiskonto, Suche ohne Schlüssel (Keyless) oder Adapter ohne Schlüssel: Kosten 0 (#836)
        try:
            ps = tool['service'].get('price_per_1k_searches')
            amount = 0.0 if free else round(run_['searches'] / 1000 * float(ps), 4) if ps is not None else None
        except (TypeError, ValueError):
            amount = None
        amounts[tool['provider']] = (amount, free)
    known = [a for a, _ in amounts.values() if a is not None]
    total = round(sum(known), 4) if known and len(known) == len(amounts) else None
    first_key = api_key(first_ok['provider'], own_only=True) if first_ok.get('requires_key', True) else ''
    meta = {'id': run_id, 'type': 'research', 'section_id': sec['id'], 'status': 'handover', 'mode': 'search_only', 'date': today,
            'provider': first_ok['provider'], 'model': '', 'web_research': True, 'searches': res['searches'],
            'sources': len(hits), 'input_tokens': 0, 'output_tokens': 0, 'cost': total}
    if len(runs) > 1:
        meta['adapters'] = search_tools.statuses(runs)
    if not first_key and first_ok.get('requires_key', True):
        meta['keyless'] = True
    if request:
        meta['request'] = request
    (folder / f'{run_id}.md').write_text(fundliste(meta, query, hits, today, n, names or cfg['name'], en, runs if len(runs) > 1 else None),
                                         encoding='utf-8')
    # Treffer maschinenlesbar neben der Lauf-Datei (#709, K4): `sources.py propose --from-run` liest sie; nichts davon wird ohne Bestätigung Quelle.
    (folder / (run_id.replace('run-', 'treffer-') + '.yml')).write_text(yaml.safe_dump({'run': run_id, 'section_id': sec['id'], 'date': today, 'query': query, 'hits': hits},
                                                              allow_unicode=True, sort_keys=False), encoding='utf-8')
    for index, tool in enumerate(t for t in tools if t['provider'] in amounts):
        amount, free = amounts[tool['provider']]
        entry = {'activity_id': f'act-research-{sec["id"]}-{run_id}' + (f'-{tool["provider"]}' if index else ''),
                 'occurred_at': now.isoformat(), 'source': 'action_api',
                 'run_id': f'research/{sec["id"]}/{run_id}', 'provider': tool['provider'], 'model': '', 'activity_type': 'research',
                 'section_id': sec['id'], 'currency': currency, 'cost_amount': amount,
                 'cost_status': 'free' if free else 'estimated' if amount is not None else 'unavailable', 'input_tokens': 0,
                 'output_tokens': 0, 'other_usage_quantity': runs[tool['provider']]['searches'],
                 'note': f'Suche über {tool["name"]}, Fundliste ohne KI' + (', Gratiskonto' if free else '' if amount is not None else ', ohne Preisangabe')}
        if runs[tool['provider']].get('request_id'):
            entry['request_id'] = str(runs[tool['provider']]['request_id'])[:200]
        write_cost(base, ch, sec, entry)
    new = set_status(text)
    if new != text:
        spath.write_text(new, encoding='utf-8')
    return dict(meta, number=number, path=str((folder / f'{run_id}.md').relative_to(base)), name=names or cfg['name'])


def quota_waiting(data, now=None):
    """Der Auftrag wartet auf freies Kontingent (#836): `quota_wait` und `not_before` liegen in der Zukunft."""
    until = (data.get('quota_wait') or {}).get('until')
    if not until:
        return False
    try:
        when = datetime.datetime.fromisoformat(str(until).replace('Z', '+00:00'))
    except ValueError:
        return False
    if when.tzinfo is None:
        when = when.replace(tzinfo=datetime.timezone.utc)
    return when > (now or datetime.datetime.now(datetime.timezone.utc))


def requests(base, now=None):
    base = Path(base)
    out = []
    for path in sorted(base.glob('chapters/*/research/*/request-*.yml')) + sorted(base.glob('matter/research/*/request-*.yml')):
        if REQUEST_RE.match(path.name):
            data = read_yaml(path)
            if not data.get('error') and not data.get('handover') and not quota_waiting(data, now):   # Fundliste (#836) wartet auf die Sitzung
                out.append((path, data))
    return out


def process(base, defaults=None, budget_low=False, now=None):
    results = []
    for path, data in requests(base, now):
        sid = str(data.get('section_id') or path.parent.name)
        try:
            if budget_low and not data.get('confirm_low_budget'):
                raise ResearchError('Weniger als 10 % des KI-Budgets übrig. Den Auftrag mit „trotzdem starten“ '
                                    'erneut stellen oder das Budget anpassen.')
            head = run(base, sid, data.get('question'), data.get('provider'), data.get('model'), defaults, now,
                       request=path.stem)
            if head.get('mode') == 'search_only':   # #836: Fundliste, der Auftrag wartet auf die Zusammenfassung der Sitzung
                data['handover'] = handover_note(head, now)
                path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
            else:
                path.unlink()
            for old in path.parent.glob('request-*.yml'):
                if REQUEST_RE.match(old.name) and read_yaml(old).get('error'):
                    old.unlink()
            results.append({'request': str(path.relative_to(base)), 'ok': True, 'run': head['path'],
                            'searches': head['searches'], 'sources': head['sources'], 'cost': head['cost'],
                            'mode': head.get('mode', 'ai')})
        except ResearchError as e:
            wait = quota_fields(e, now, data) if isinstance(e, QuotaError) else None
            if wait:   # #836: wartet auf freies Kontingent, kein Fehlschlag
                data.update(wait)
                path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
                results.append({'request': str(path.relative_to(base)), 'ok': False, 'waiting': True, 'error': str(e)})
                continue
            data.update({'error': str(e), 'failed_at': (now or datetime.datetime.now(datetime.timezone.utc))
                         .replace(microsecond=0).isoformat()})
            path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
            results.append({'request': str(path.relative_to(base)), 'ok': False, 'error': str(e)})
    return results


def summary(results):
    lines = []
    for r in results:
        if r['ok'] and r.get('mode') == 'search_only':
            lines.append(f'- Fundliste gespeichert: {r["run"]} ({r["searches"]} Suchanfragen, {r["sources"]} Treffer; '
                         'die Sitzung fasst sie beim nächsten Einstieg zusammen)')
        elif r.get('waiting'):   # #836
            lines.append(f'- Wartet auf freies Kontingent ({r["request"]}): {r["error"]}')
        elif r['ok']:
            cost = 'Kosten ohne Preisangabe' if r['cost'] is None else f'etwa {r["cost"]:.4f}'.replace('.', ',')
            lines.append(f'- Recherche gespeichert: {r["run"]} ({r["searches"]} Suchanfragen, {r["sources"]} Quellen, {cost})')
        else:
            lines.append(f'- Nicht recherchiert ({r["request"]}): {r["error"]}')
    return '\n'.join(lines) or '- Keine offenen Rechercheaufträge.'


def main(argv=None):
    ap = argparse.ArgumentParser(description='Recherche mit Internet über den eingestellten Anbieter (#462).')
    ap.add_argument('base')
    ap.add_argument('cmd', choices=['provider', 'run', 'process'])
    ap.add_argument('--section')
    ap.add_argument('--question')
    ap.add_argument('--provider')
    ap.add_argument('--model')
    ap.add_argument('--defaults', help='ghostwriter.yml des Standard-Branchs (Einstellungen der Bibliothek)')
    ap.add_argument('--budget-low', action='store_true', help='limits.py meldet: weniger als 10 % Budget übrig')
    ap.add_argument('--confirm-low-budget', action='store_true')
    ap.add_argument('--each', action='store_true',
                    help='provider: Secret-Namen je Anbieter (secret_<id>) für die Action, je Auftrag kann der Anbieter wechseln')
    a = ap.parse_args(argv)
    defaults = a.defaults if a.defaults and Path(a.defaults).is_file() else None
    try:
        if a.cmd == 'provider' and a.each:
            lines = []
            for pid in PROVIDERS:
                try:
                    lines.append(f'secret_{pid}={resolve(a.base, defaults, pid)["secret"]}')
                except ResearchError:
                    continue
            try:   # #836: Suchdienst für die Fundliste (nur der Name des Secrets)
                book = read_yaml(Path(a.base) / 'ghostwriter.yml').get('ai_providers') or {}
                lib = (read_yaml(defaults).get('ai_providers') or {}) if defaults else {}
                found = search_tool(book, 'buch') or (search_tool(lib, 'bibliothek') if lib else None)
                if found:
                    lines.append(f'secret_{found["provider"]}={found["secret"]}')
            except ResearchError:
                pass
            print('\n'.join(lines) or 'Kein Anbieter mit API eingestellt.')
            out = os.environ.get('GITHUB_OUTPUT')
            if out and lines:
                with open(out, 'a', encoding='utf-8') as f:
                    f.write('\n'.join(lines) + '\n')
            return 0
        if a.cmd == 'provider':
            c = resolve(a.base, defaults, a.provider, a.model)
            print(json.dumps({k: c[k] for k in ('provider', 'model', 'secret', 'name', 'from', 'mode')}, ensure_ascii=False))
            out = os.environ.get('GITHUB_OUTPUT')
            if out:
                with open(out, 'a', encoding='utf-8') as f:
                    f.write(f'provider={c["provider"]}\nsecret={c["secret"]}\nname={c["name"]}\n')
            return 0
        if a.cmd == 'run':
            if not a.section:
                raise ResearchError('--section fehlt.')
            if a.budget_low and not a.confirm_low_budget:
                raise ResearchError('Weniger als 10 % des KI-Budgets übrig. Mit confirm_low_budget trotzdem starten.')
            h = run(a.base, a.section, a.question, a.provider, a.model, defaults)
            print(summary([{'ok': True, 'run': h['path'], 'searches': h['searches'], 'sources': h['sources'],
                            'cost': h['cost'], 'mode': h.get('mode', 'ai')}]))
            return 0
        res = process(a.base, defaults, a.budget_low)
        print(summary(res))
        return 0 if all(r['ok'] for r in res) else 1
    except ResearchError as e:
        print(f'::error::{e}')
        return 2


if __name__ == '__main__':
    sys.exit(main())
