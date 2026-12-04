import base64
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

spec = importlib.util.spec_from_file_location('chapter_test', Path(__file__).with_name('chapter_test.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class ChapterTest(unittest.TestCase):
    def test_extract_real_chapter(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            sections = m.prepare(out)
            text = (out / 'kapitel-1.txt').read_text()
            self.assertEqual(len(sections), 9)
            for forbidden in ('Ziel des Abschnitts', 'PLATZHALTER', 'MEDIZIN PRÜFEN', 'QUELLE PRÜFEN', '|', '**'):
                self.assertNotIn(forbidden, text)
            self.assertIn('Bei Erwachsenen', text)
            self.assertIn('Impulsivität', text)
            self.assertEqual(text, '\n\n'.join(s['text'] for s in sections))

    def test_audio_and_timing(self):
        audio = io.BytesIO()
        with wave.open(audio, 'wb') as wav:
            wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(24000)
            wav.writeframes(b'\x00\x00' * 2400)
        body = json.dumps({'audio_b64': base64.b64encode(audio.getvalue()).decode()}).encode()
        def response(request, timeout):
            payload = json.loads(request.data)
            self.assertEqual(payload['language'], 'german')
            self.assertEqual(payload['voice_path'], 'samples/Juri.mp3')
            return io.BytesIO(body)
        with tempfile.TemporaryDirectory() as tmp, patch.object(m, 'urlopen', side_effect=response):
            out = Path(tmp)
            m.generate([{'source': 'test', 'text': 'Ein Test.'}] * 2, out)
            with wave.open(str(out / 'kapitel-1.wav')) as wav:
                self.assertEqual(wav.getnframes(), 4800)
            report = json.loads((out / 'messwerte.json').read_text())
            self.assertEqual(len(report['sections']), 2)
            self.assertIn('Hörkontrolle', report['status'])

    def test_failure_is_recorded(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(m, 'urlopen', side_effect=TimeoutError('Zeitlimit')):
            out = Path(tmp)
            with self.assertRaises(TimeoutError):
                m.generate([{'source': 'test', 'text': 'Test'}], out)
            self.assertEqual(json.loads((out / 'messwerte.json').read_text())['status'], 'Fehlgeschlagen')


if __name__ == '__main__':
    unittest.main()
