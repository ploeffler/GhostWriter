"""Begrenzter Hörbuchversuch: festes Testkapitel, keine Buchfreigabe."""
import argparse
import base64
import io
import json
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen
import wave

ROOT = Path(__file__).resolve().parents[2]
CHAPTER = ROOT / 'tests/fixtures/adhs/chapters/01-endlich-eine-erklaerung'


def spoken_text(source):
    if '\n## Manuskript\n' not in source:
        raise ValueError('Manuskriptbereich fehlt')
    text = source.split('\n## Manuskript\n', 1)[1]
    text = re.split(r'\n## ', text, maxsplit=1)[0]
    text = re.sub(r'\[(?:PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN)[^\]]*\]', '', text)
    lines = []
    for line in text.splitlines():
        if re.fullmatch(r'\s*\|?[\s:|\-]+\|?\s*', line):
            continue
        if line.strip().startswith('|'):
            line = '. '.join(c.strip() for c in line.strip().strip('|').split('|')) + '.'
        line = re.sub(r'^\s*(?:#{1,6}\s+|>\s*|[-*]\s+)', '', line)
        line = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', line)
        line = line.replace('*', '').replace('`', '').strip()
        if line:
            lines.append(line)
    return '\n\n'.join(lines)


def prepare(out):
    out.mkdir(parents=True, exist_ok=True)
    sections = []
    for path in sorted((CHAPTER / 'sections').glob('*.md')):
        source = path.read_text()
        title = re.search(r'^title: "(.*)"$', source, re.M).group(1)
        text = title + '.\n\n' + spoken_text(source)
        sections.append({'source': str(path.relative_to(ROOT)), 'text': text})
    if len(sections) != 9:
        raise ValueError('Erwartet: neun Abschnitte des ersten Testkapitels')
    sections[0]['text'] = 'Endlich eine Erklärung.\n\n' + sections[0]['text']
    (out / 'kapitel-1.txt').write_text('\n\n'.join(s['text'] for s in sections))
    (out / 'eingabe.json').write_text(json.dumps(sections, ensure_ascii=False, indent=2))
    return sections


def generate(sections, out):
    report = {'status': 'läuft', 'model': 'TontaubeV1.1-Turbo', 'voice': 'Juri',
              'quality_review': 'Nicht durchgeführt; keine automatische Vollständigkeitsprüfung.', 'sections': []}
    target = out / 'messwerte.json'
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    params = None
    combined = bytearray()
    try:
        for number, section in enumerate(sections, 1):
            started = time.monotonic()
            payload = {'text': section['text'], 'language': 'german', 'tag': 'audiobook',
                       'voice_path': 'samples/Juri.mp3', 'format': 'wav', 'verbalizer': 'off'}
            request = Request('http://127.0.0.1:8080/predict', data=json.dumps(payload).encode(),
                              headers={'Content-Type': 'application/json'})
            with urlopen(request, timeout=600) as response:
                result = json.load(response)
            audio = base64.b64decode(result['audio_b64'], validate=True)
            with wave.open(io.BytesIO(audio), 'rb') as wav:
                current = (wav.getnchannels(), wav.getsampwidth(), wav.getframerate())
                if params is not None and current != params:
                    raise ValueError('Audioformate stimmen nicht überein')
                params = current
                duration = wav.getnframes() / wav.getframerate()
                if duration <= 0:
                    raise ValueError('Leere Audioantwort')
                combined.extend(wav.readframes(wav.getnframes()))
            (out / f'abschnitt-{number:02}.wav').write_bytes(audio)
            elapsed = time.monotonic() - started
            report['sections'].append({'source': section['source'], 'words': len(section['text'].split()),
                                       'generation_seconds': round(elapsed, 2), 'audio_seconds': round(duration, 2),
                                       'real_time_factor': round(elapsed / duration, 3)})
            target.write_text(json.dumps(report, ensure_ascii=False, indent=2))
        with wave.open(str(out / 'kapitel-1.wav'), 'wb') as wav:
            wav.setnchannels(params[0]); wav.setsampwidth(params[1]); wav.setframerate(params[2])
            wav.writeframes(combined)
        report['status'] = 'Audio erzeugt; Hörkontrolle und Textvergleich ausstehend'
    except Exception as exc:
        report['status'] = 'Fehlgeschlagen'
        report['error'] = str(exc)
        raise
    finally:
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--generate', action='store_true')
    args = parser.parse_args()
    sections = prepare(args.output)
    print(f'{len(sections)} Abschnitte, {sum(len(s["text"].split()) for s in sections)} Wörter vorbereitet')
    if args.generate:
        generate(sections, args.output)
