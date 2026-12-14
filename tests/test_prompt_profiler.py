import copy
import json
import sys
import subprocess
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import prompt_profiler as profiler


class PromptProfilerTests(unittest.TestCase):
    def test_read_only_no_content_in_report(self):
        for adapter in ('openai-chat', 'anthropic-messages'):
            with self.subTest(adapter=adapter):
                payload = {'model': 'test', 'system': 'Vertraulicher Manuskripttext',
                           'messages': [{'role': 'user', 'content': 'Geheime Unterhaltung'}],
                           'tools': [{'name': 'private_tool', 'description': 'Vertrauliches Werkzeug'}]}
                before = copy.deepcopy(payload)
                plan = profiler.request_plan(payload, adapter)
                plan_before = copy.deepcopy(plan)
                result = profiler.report(plan, payload)
                self.assertEqual(payload, before)
                self.assertEqual(plan, plan_before)
                serialized = json.dumps(result)
                for private in ('Vertraulicher Manuskripttext', 'Geheime Unterhaltung', 'private_tool'):
                    self.assertNotIn(private, serialized)
                self.assertEqual(result['visibility']['provider_internal'], 'unknown')
                self.assertIsNone(result['usage']['cost'])
                self.assertEqual(result['measurement']['status'], 'estimated')

    def test_duplicates_preserve_order_and_sources(self):
        message = {'role': 'system', 'content': 'Regel beibehalten'}
        payload = {'model': 'test', 'messages': [message, message, {'role': 'user', 'content': 'Aufgabe'}]}
        result = profiler.report(profiler.request_plan(payload, 'openai-chat'), payload)
        self.assertEqual(result['findings'][0]['sources'], ['$.messages[0]', '$.messages[1]'])
        self.assertEqual([r['position'] for r in result['components']], [0, 1, 2])
        self.assertEqual(len(payload['messages']), 3)

    def test_multimodal_is_not_claimed_measured(self):
        payload = {'messages': [{'role': 'user', 'content': [{'type': 'image_url', 'image_url': {'url': 'secret'}}]}]}
        result = profiler.report(profiler.request_plan(payload, 'openai-chat'), payload)
        self.assertEqual(result['measurement']['multimodal_tokens'], 'unknown')
        self.assertNotIn('secret', json.dumps(result))

    def test_changed_content_changes_fingerprint(self):
        def fingerprint(text):
            payload = {'messages': [{'role': 'user', 'content': text}]}
            return profiler.report(profiler.request_plan(payload, 'openai-chat'), payload)['visible_request']['fingerprint']
        self.assertNotEqual(fingerprint('eins'), fingerprint('zwei'))

    def test_cli_rejects_invalid_input_without_echo(self):
        result = subprocess.run(
            [sys.executable, str(Path(profiler.__file__)), '--adapter', 'openai-chat'],
            input='{"private": "Manuskript-geheim", broken}', text=True, capture_output=True)
        self.assertEqual(result.returncode, 2)
        self.assertNotIn('Manuskript-geheim', result.stdout + result.stderr)
        self.assertEqual(result.stdout, '')

    def test_core_metadata_is_preserved_without_original_text(self):
        part = profiler.component('Quellen nennen', source='START.md#3', kind='rule',
                                  scope='global', priority='required', activation='research', layer='core')
        plan = {'adapter': 'openai-chat', 'model': 'test', 'components': [part]}
        result = profiler.report(plan, {'messages': []})
        row = result['components'][0]
        self.assertEqual(row['source'], 'START.md#3')
        self.assertEqual(row['priority'], 'required')
        self.assertEqual(row['activation'], 'research')
        self.assertEqual(row['layer'], 'core')
        self.assertNotIn('Quellen nennen', json.dumps(result))

    def test_usage_semantics_and_missing_fields(self):
        usage = profiler.provider_usage({'usage': {'input_tokens': 7, 'output_tokens': 2,
            'cache_creation_input_tokens': 11, 'cache_read_input_tokens': 13}}, 'anthropic-messages')
        self.assertEqual(usage['prompt_tokens'], 31)
        self.assertEqual(usage['uncached_input_tokens'], 7)
        self.assertIsNone(profiler.provider_usage({'usage': {'input_tokens': 7}},
                                                'anthropic-messages')['prompt_tokens'])
        usage = profiler.provider_usage({'usage': {'prompt_tokens': 31, 'completion_tokens': 2,
            'prompt_tokens_details': {'cached_tokens': 13}}}, 'openai-chat')
        self.assertEqual(usage['prompt_tokens'], 31)
        self.assertEqual(usage['cache_read_tokens'], 13)
        self.assertIsNone(usage['cache_write_tokens'])
        self.assertIsNone(profiler.count(True))
        self.assertIsNone(profiler.count(-1))

    def test_aggregation_preserves_unknown_and_tracks_retransmission(self):
        payload = {'model': 'test', 'messages': [{'role': 'system', 'content': 'Regel'}]}
        first = profiler.Capture(payload, 'openai-chat').finish({'usage': {'prompt_tokens': 12}})
        second = profiler.Capture(payload, 'openai-chat').finish()
        summary = profiler.aggregate([first, second])
        self.assertEqual(summary['usage']['prompt_tokens'],
                         {'known_sum': 12, 'known_calls': 1, 'unknown_calls': 1})
        self.assertEqual(len(summary['repeated_components']), 1)
        self.assertEqual(summary['cache_savings'], 'unknown')
        self.assertNotIn('Regel', json.dumps(summary))

    def test_transport_capture_is_opt_in_and_preserves_request_and_result(self):
        import contextlib
        import io
        from unittest.mock import patch, MagicMock
        import analyze
        for provider in ('openai', 'anthropic'):
            with self.subTest(provider=provider):
                response = {'choices': [{'message': {'content': 'Antwort-geheim'}}],
                            'content': [{'type': 'text', 'text': 'Antwort-geheim'}],
                            'usage': {'prompt_tokens': 20, 'completion_tokens': 3,
                                      'input_tokens': 20, 'output_tokens': 3}}
                sent = []
                def transport(req, **kwargs):
                    sent.append((req.full_url, req.data, dict(req.headers), kwargs))
                    result = MagicMock()
                    result.__enter__.return_value.read.return_value = json.dumps(response).encode()
                    return result
                with patch.dict('os.environ', {}, clear=True), patch.object(analyze.urllib.request, 'urlopen', transport):
                    plain_log, profile_log = io.StringIO(), io.StringIO()
                    with contextlib.redirect_stderr(plain_log):
                        plain = analyze.call_llm(provider, 'FAKE-TEST-KEY', 'test-model', 'System-geheim', 'Buch-geheim')
                    with patch.dict('os.environ', {'GHOSTWRITER_PROMPT_PROFILE': '1'}), contextlib.redirect_stderr(profile_log):
                        profiled = analyze.call_llm(provider, 'FAKE-TEST-KEY', 'test-model', 'System-geheim', 'Buch-geheim')
                self.assertEqual(plain, profiled)
                self.assertEqual(sent[0], sent[1])
                self.assertEqual(plain_log.getvalue(), '')
                text = profile_log.getvalue()
                for secret in ('FAKE-TEST-KEY', 'System-geheim', 'Buch-geheim', 'Antwort-geheim'):
                    self.assertNotIn(secret, text)
                entry = json.loads(text.removeprefix('GHOSTWRITER_PROFILE '))
                self.assertEqual(entry['transport_status'], 'response_received')
                self.assertEqual(entry['transport_body']['bytes'], len(sent[1][1]))
                import hashlib
                self.assertEqual(entry['transport_body']['fingerprint'], hashlib.sha256(sent[1][1]).hexdigest())
                self.assertEqual(len(entry['core_components']), 2)
                self.assertEqual(entry['visibility']['ghostwriter_core'], 'captured_call_arguments')
                self.assertEqual(entry['usage']['status'], 'provider_reported')

    def test_transport_failure_keeps_exception_and_omits_error_content(self):
        import contextlib
        import io
        import urllib.request
        from unittest.mock import patch
        import analyze
        log = io.StringIO()
        failure = RuntimeError('Vertraulicher-Providerfehler')
        req = urllib.request.Request('https://example.invalid', data=b'{"messages": []}')
        with patch.dict('os.environ', {'GHOSTWRITER_PROMPT_PROFILE': '1'}), \
             patch.object(analyze.urllib.request, 'urlopen', side_effect=failure), \
             contextlib.redirect_stderr(log):
            with self.assertRaises(RuntimeError) as caught:
                analyze.send_llm(req, 'openai-chat')
        self.assertIs(caught.exception, failure)
        self.assertNotIn('Vertraulicher-Providerfehler', log.getvalue())
        entry = json.loads(log.getvalue().removeprefix('GHOSTWRITER_PROFILE '))
        self.assertEqual(entry['transport_status'], 'failed')
        self.assertEqual(entry['usage']['status'], 'unavailable')

    def test_profiler_failure_does_not_change_transport_result(self):
        import contextlib
        import io
        from unittest.mock import patch, MagicMock
        import analyze
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"choices":[{"message":{"content":"ok"}}]}'
        log = io.StringIO()
        with patch.dict('os.environ', {'GHOSTWRITER_PROMPT_PROFILE': '1'}, clear=True), \
             patch.object(profiler, 'component', side_effect=RuntimeError('Nicht-ausgeben')), \
             patch.object(analyze.urllib.request, 'urlopen', return_value=response), \
             contextlib.redirect_stderr(log):
            self.assertEqual(analyze.call_llm('openai', 'FAKE', 'test', 'Regel', 'Aufgabe'), ('ok', 0, 0))
        self.assertNotIn('Nicht-ausgeben', log.getvalue())
        self.assertIn('konnte nicht vorbereitet werden', log.getvalue())

    def test_aggregate_cli_reads_prefixed_reports(self):
        payload = {'messages': [{'role': 'user', 'content': 'Nicht-im-Report'}]}
        report = profiler.Capture(payload, 'openai-chat').finish({'usage': {'prompt_tokens': 9}})
        result = subprocess.run(
            [sys.executable, str(Path(profiler.__file__)), '--aggregate'],
            input='GHOSTWRITER_PROFILE ' + json.dumps(report) + '\n', text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        summary = json.loads(result.stdout)
        self.assertEqual(summary['calls'], 1)
        self.assertEqual(summary['usage']['prompt_tokens']['known_sum'], 9)
        self.assertEqual(summary['usage']['cache_read_tokens']['unknown_calls'], 1)
        self.assertNotIn('Nicht-im-Report', result.stdout)

    def test_pipe_projection_excludes_non_model_metadata(self):
        payload = {'model': 'local', 'messages': [{'role': 'user', 'content': 'PRIVATE'}],
                   'metadata': {'callable': lambda: None, 'secret': 'DO_NOT_DISPLAY'},
                   'options': {'num_ctx': 32768}}
        before_messages = copy.deepcopy(payload['messages'])
        result = profiler.openwebui_report(payload)
        self.assertEqual(payload['messages'], before_messages)
        self.assertEqual(result['coverage']['excluded_top_level_fields'], 1)
        self.assertNotIn('PRIVATE', json.dumps(result))
        self.assertNotIn('DO_NOT_DISPLAY', json.dumps(result))
        self.assertIsNone(result['usage']['cost'])

    def test_single_file_pipe_uses_current_shared_core(self):
        import build_openwebui_profiler
        self.assertTrue(build_openwebui_profiler.build(check=True))

    def test_origin_labels_are_explicit_and_allowlisted(self):
        payload = {'messages': [{'role': 'system', 'content': 'Gleicher Text'}]}
        unknown = profiler.openwebui_report(payload)
        self.assertEqual(unknown['components'][0]['origin'], 'unknown')
        supplied = profiler.openwebui_report(payload, [{'source': 'openwebui.input.messages', 'position': 4}])
        self.assertEqual(supplied['components'][0]['origin_position'], 4)
        invalid = profiler.openwebui_report(payload, [{'source': 'PRIVATE_ORIGIN'}])
        self.assertEqual(invalid['components'][0]['origin'], 'unknown')
        self.assertNotIn('PRIVATE_ORIGIN', json.dumps(invalid))

    def test_book_plan_categorizes_core_and_does_not_expose_text(self):
        import hashlib
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / 'chapters' / 'ch-01' / 'sections').mkdir(parents=True)
            start = base / 'START.md'
            start.write_text('START-GEHEIM: Quellen nennen.', encoding='utf-8')
            config = base / 'ghostwriter.yml'
            config.write_text(
                'project:\n  title: BUCH-GEHEIM\n'
                'rules:\n  - Regel-GEHEIM\n'
                'style: Stil-GEHEIM\n'
                'workflow:\n  review: true\n'
                'structure:\n  chapters:\n  - id: ch-01\n    title: Kapitel\n'
                '    path: chapters/ch-01\n    status: planned\n    sections:\n'
                '    - id: sec-01-01\n      title: Abschnitt\n'
                '      path: chapters/ch-01/sections/sec-01-01.md\n', encoding='utf-8')
            section = base / 'chapters' / 'ch-01' / 'sections' / 'sec-01-01.md'
            section.write_text('MANUSKRIPT-GEHEIM', encoding='utf-8')
            task = base / 'task.md'
            task.write_text('AUFGABE-GEHEIM', encoding='utf-8')
            chat = base / 'chat.md'
            chat.write_text('VERLAUF-GEHEIM', encoding='utf-8')
            paths = (start, config, section, task, chat)
            before = {str(path): hashlib.sha256(path.read_bytes()).hexdigest() for path in paths}
            result = profiler.book_report(base, task_file=task, section='1.1',
                                          conversation_file=chat, model='test')
            after = {str(path): hashlib.sha256(path.read_bytes()).hexdigest() for path in paths}
            self.assertEqual(before, after)
            text = json.dumps(result)
            for secret in ('START-GEHEIM', 'BUCH-GEHEIM', 'Regel-GEHEIM', 'Stil-GEHEIM',
                           'MANUSKRIPT-GEHEIM', 'AUFGABE-GEHEIM', 'VERLAUF-GEHEIM'):
                self.assertNotIn(secret, text)
            self.assertEqual(result['adapter'], 'ghostwriter-core')
            self.assertEqual(result['visibility']['adapter_payload'], 'not_observed')
            self.assertEqual(result['visibility']['ghostwriter_core'], 'core_plan')
            self.assertEqual([row['kind'] for row in result['components']],
                             ['instructions', 'project', 'rules', 'style', 'workflow', 'context', 'task', 'conversation'])
            self.assertEqual([row['scope'] for row in result['components']],
                             ['global', 'book', 'book', 'book', 'book', 'section', 'task', 'conversation'])
            self.assertEqual(result['layers']['core']['components'], 8)
            self.assertEqual(result['visible_request']['characters'],
                             sum(row['characters'] for row in result['components']))
            self.assertFalse(result['measurement']['includes_serialization'])
            self.assertEqual(result['measurement']['status'], 'estimated')
            self.assertTrue(all(row['token_status'] == 'estimated' for row in result['components']))
            self.assertEqual(result['cache']['candidate'], 'stable_prefix')

    def test_book_plan_rejects_missing_files_without_echo(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            with self.assertRaisesRegex(ValueError, 'ghostwriter.yml fehlt'):
                profiler.book_plan(base)
            (base / 'ghostwriter.yml').write_text('project: {}\nstructure: {chapters: []}\n',
                                                  encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'nicht gefunden'):
                profiler.book_plan(base, section='1.1')

    def test_enriched_findings_are_review_only_and_do_not_expose_text(self):
        first = ('Quellen sind Pflicht. Bitte jede Aussage mit einer Fundstelle belegen '
                 'und Unsicherheiten ausdrücklich nennen.')
        second = ('Quellen sind Pflicht. Bitte jede Aussage mit einer Fundstelle belegen '
                  'und Unsicherheiten ausdrücklich benennen.')
        parts = [
            profiler.component(first, source='START.md#1', kind='instructions', scope='global',
                               priority='required', activation='always', layer='core', position=0),
            profiler.component(second, source='START.md#2', kind='instructions', scope='global',
                               priority='required', activation='always', layer='core', position=1),
            profiler.component(first, source='START.md#3', kind='instructions', scope='global',
                               priority='required', activation='always', layer='core', position=2),
            profiler.component('Figuren immer beim Namen nennen und Quellen angeben.',
                               source='task#1', kind='task', scope='task', priority='required',
                               activation='task', layer='core', position=3),
            profiler.component('Figuren nie beim Namen nennen und Quellen angeben.',
                               source='task#2', kind='task', scope='task', priority='required',
                               activation='task', layer='core', position=4),
        ]
        plan = {'adapter': 'ghostwriter-core', 'model': 'test', 'components': parts}
        result = profiler.enrich_report(profiler.report(plan, None), plan)
        kinds = {finding['kind'] for finding in result['findings']}
        self.assertIn('exact_duplicate', kinds)
        self.assertIn('near_duplicate', kinds)
        self.assertIn('possible_conflict', kinds)
        self.assertTrue(all(finding['action'] == 'review_only' for finding in result['findings']))
        self.assertEqual(len(result['repeated_content']), 1)
        self.assertTrue(result['suggestions'])
        text = json.dumps(result)
        for secret in ('Quellen sind Pflicht', 'Figuren immer', 'Figuren nie'):
            self.assertNotIn(secret, text)

    def test_tokenizer_fallback_is_explicit(self):
        part = profiler.component('Ein kurzer Satz.', source='START.md#1', kind='instructions',
                                  scope='global', priority='required', activation='always', layer='core')
        plan = {'adapter': 'ghostwriter-core', 'model': 'unbekannt', 'components': [part]}
        result = profiler.enrich_report(profiler.report(plan, None), plan, tokenizer='tiktoken')
        if result['measurement']['status'] == 'measured':
            self.assertTrue(result['measurement']['tokenizer'].startswith('tiktoken:'))
        else:
            self.assertEqual(result['measurement']['tokenizer'], 'tiktoken_unavailable')
            self.assertEqual(result['components'][0]['token_status'], 'estimated')

    def test_book_cli_outputs_metadata_without_text(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / 'chapters' / 'ch-01' / 'sections').mkdir(parents=True)
            (base / 'START.md').write_text('START-CLI-GEHEIM', encoding='utf-8')
            (base / 'ghostwriter.yml').write_text(
                'project:\n  title: BUCH-CLI-GEHEIM\n'
                'structure:\n  chapters:\n  - id: ch-01\n    title: Kapitel\n'
                '    path: chapters/ch-01\n    status: planned\n    sections:\n'
                '    - id: sec-01-01\n      title: Abschnitt\n'
                '      path: chapters/ch-01/sections/sec-01-01.md\n', encoding='utf-8')
            (base / 'chapters' / 'ch-01' / 'sections' / 'sec-01-01.md').write_text(
                'MANUSKRIPT-CLI-GEHEIM', encoding='utf-8')
            result = subprocess.run(
                [sys.executable, str(Path(profiler.__file__)), '--book', str(base),
                 '--section', '1.1'], text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(result.stdout)
            self.assertEqual(report['adapter'], 'ghostwriter-core')
            self.assertNotIn('START-CLI-GEHEIM', result.stdout)
            self.assertNotIn('MANUSKRIPT-CLI-GEHEIM', result.stdout)
