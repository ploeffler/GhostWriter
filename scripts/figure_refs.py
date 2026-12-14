"""Figuren-Kennungen je Anbieter und Altersstufen (#801).

Liest nur die Figurenliste aus `ghostwriter.yml` (Einträge `provider_names` und
`age_stages`); kein Netz, keine Schlüssel. Die Auflösung ist absichtlich streng:
Fehlt eine Kennung oder ist sie mehrdeutig, gibt es einen klaren Fehler statt
eines stillen Weglassens.
"""

KINDS = ('character', 'lora', 'voice', 'style')


class FigureRefError(Exception):
    pass


def _label(character):
    return str(character.get('name') or character.get('id') or 'Figur')


def stages(character):
    return list(character.get('age_stages') or [])


def stage(character, stage_id=None):
    """Altersstufe mit dieser ID; ohne ID None."""
    if not stage_id:
        return None
    hit = next((s for s in stages(character) if s.get('id') == stage_id), None)
    if not hit:
        known = ', '.join(str(s.get('id')) for s in stages(character) if s.get('id')) or 'keine'
        raise FigureRefError(f'{_label(character)}: Altersstufe {stage_id} fehlt (bekannt: {known}).')
    return hit


def entries(character, provider):
    """Alle Kennungen eines Anbieters; fehlt der Anbieter, ein Fehler mit den bekannten Anbietern."""
    out = list(((character.get('provider_names') or {}).get(provider) or []))
    if not out:
        known = ', '.join(sorted(character.get('provider_names') or {})) or 'keine'
        raise FigureRefError(f'{_label(character)}: keine Kennung für {provider} (bekannt: {known}).')
    return out


def name(character, provider, stage_id=None, kind=None):
    """Eine Kennung als Kopie: `{name, kind, stage?, note?}`.

    Mit Altersstufe gilt die genaue Stufe, sonst eine Kennung ohne Stufe. Ohne
    Altersstufe ist eine einzige Kennung eindeutig; mehrere verlangen `stage`
    oder `kind`.
    """
    if stage_id:
        stage(character, stage_id)
    found = entries(character, provider)
    if kind:
        found = [e for e in found if e.get('kind') == kind]
    if stage_id:
        exact = [e for e in found if e.get('stage') == stage_id]
        found = exact or [e for e in found if not e.get('stage')]
    else:
        generic = [e for e in found if not e.get('stage')]
        found = generic or found
    if not found:
        parts = []
        if stage_id:
            parts.append(f'Altersstufe {stage_id}')
        if kind:
            parts.append(f'Art {kind}')
        detail = ' und '.join(parts) or 'diese Auswahl'
        known = ', '.join(sorted({str(e.get('kind')) for e in entries(character, provider) if e.get('kind')})) or 'keine'
        raise FigureRefError(f'{_label(character)}: keine Kennung für {provider} ({detail}; bekannt: {known}).')
    if len(found) > 1:
        kinds = ', '.join(sorted({str(e.get('kind')) for e in found if e.get('kind')})) or 'ohne Art'
        stages_known = ', '.join(sorted({str(e.get('stage')) for e in found if e.get('stage')})) or 'ohne Stufe'
        raise FigureRefError(f'{_label(character)}: mehrere Kennungen für {provider} ({kinds}; Stufen: {stages_known}). '
                             'Bitte Altersstufe oder Art angeben.')
    return dict(found[0])


def reference(character, stage_id):
    """Referenzbild-ID einer Altersstufe."""
    hit = stage(character, stage_id)
    if not hit or not hit.get('reference'):
        raise FigureRefError(f'{_label(character)}: Altersstufe {stage_id} hat kein Referenzbild.')
    return hit['reference']


def payload(character, provider='fal', stage_id=None, kind=None):
    """Aufgelöste Kennung für einen Auftrag: Anbieter, Name, Art, Stufe und Referenzbild."""
    hit = name(character, provider, stage_id, kind)
    sid = hit.get('stage') or stage_id
    out = {'provider': provider, 'name': hit['name'], 'kind': hit['kind']}
    if sid:
        hit_stage = stage(character, sid)
        out['stage'] = sid
        out['stage_label'] = hit_stage.get('label', '')
        if hit_stage.get('reference'):
            out['reference'] = hit_stage['reference']
    if hit.get('note'):
        out['note'] = hit['note']
    return out
