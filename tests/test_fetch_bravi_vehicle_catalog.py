"""Mock HTTP only: the importer must never contact the real provider in tests."""
from __future__ import annotations

from collections import deque
import contextlib
import datetime as dt
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.parse
import warnings

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/fetch-bravi-vehicle-catalog.py'
SPEC = importlib.util.spec_from_file_location('bravi_catalog_fetcher', SCRIPT)
bravi = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bravi)

USER = 'synthetic-user-never-log'
PASSWORD = 'synthetic-password-never-log'
ACCESS = 'synthetic.access-token-never-log'
REFRESH = 'synthetic.refresh-token-never-use'
NOW = dt.datetime(2026, 12, 10, 3, 0, 0, tzinfo=dt.timezone.utc)


def item(number=1, **changes):
    row = {
        'manufacturer_code': '0001', 'manufacturer_value': '가상 제조사',
        'model_group_code': '0010', 'model_group_value': '가상 차명',
        'model_code': '0100', 'model_value': '가상 세대',
        'badge_group_code': '1000', 'badge_group_value': '가상 등급군',
        'badge_code': '2000', 'badge_value': '가상 등급',
        'badge_detail_code': str(number).zfill(6), 'badge_detail_value': '가상 세부등급 ' + str(number),
        'manufacturer_eng_name': None, 'listing_count': None,
    }
    row.update(changes)
    return row


def page(rows, *, total=None, offset=0, limit=1000, **extra):
    return {'items': rows, 'total': len(rows) if total is None else total,
            'limit': limit, 'offset': offset, **extra}


def token(**changes):
    value = {'access_token': ACCESS, 'refresh_token': REFRESH,
             'token_type': 'bearer', 'expires_in': 3600}
    value.update(changes)
    return value


class Response:
    def __init__(self, value=None, *, raw=None, status=200, headers=None, url=None, length=True):
        self.raw = raw if raw is not None else json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.buffer = io.BytesIO(self.raw)
        self.headers = {'Content-Type': 'application/json'}
        if length:
            self.headers['Content-Length'] = str(len(self.raw))
        self.headers.update(headers or {})
        self.status, self.url, self.closed, self.reads = status, url, False, 0

    def read(self, count):
        self.reads += 1
        return self.buffer.read(count)

    def getcode(self):
        return self.status

    def geturl(self):
        return self.url

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.closed = True


class Opener:
    def __init__(self, actions):
        self.actions, self.requests = deque(actions), []

    def open(self, request, timeout):
        self.requests.append((request, timeout))
        if not self.actions:
            raise AssertionError('An unexpected mock HTTP request was made')
        action = self.actions.popleft()
        if isinstance(action, BaseException):
            raise action
        response = action(request) if callable(action) else action
        if response.url is None:
            response.url = request.full_url
        return response


def http_error(status, **headers):
    return urllib.error.HTTPError('https://untrusted.invalid/' + PASSWORD, status,
                                  'untrusted ' + ACCESS, headers,
                                  io.BytesIO((PASSWORD + REFRESH).encode()))


def client(actions, *, login=True, **kwargs):
    delays = []
    opener = Opener(([Response(token())] if login else []) + actions)
    instance = bravi.BraviCatalogClient(USER, PASSWORD, opener=opener,
                                        sleep=delays.append, utcnow=lambda: NOW, **kwargs)
    return instance, opener, delays


def curl_wire(value, *, status=200, headers=None, prefix=b''):
    body = json.dumps(value, ensure_ascii=False).encode('utf-8')
    fields = {'content-type': 'application/json', 'content-length': str(len(body)), **(headers or {})}
    return prefix + ('HTTP/2 ' + str(status) + '\r\n' + ''.join(
        name + ': ' + value + '\r\n' for name, value in fields.items()) + '\r\n').encode() + body


class CaptureInput(io.BytesIO):
    captured = None

    def close(self):
        self.captured = self.getvalue()
        super().close()


class CurlProcess:
    def __init__(self, output=b'', *, exit_code=0, wait_timeout=False):
        self.stdin, self.stdout = CaptureInput(), io.BytesIO(output)
        self.exit_code, self.returncode, self.killed = exit_code, None, False
        self.wait_timeout = wait_timeout

    def wait(self, timeout):
        if self.wait_timeout:
            raise subprocess.TimeoutExpired('curl', timeout)
        if self.returncode is None:
            self.returncode = self.exit_code
        return self.returncode

    def poll(self):
        return self.returncode

    def kill(self):
        self.killed, self.returncode = True, -9


class CurlFactory:
    def __init__(self, actions):
        self.actions, self.calls = deque(actions), []

    def __call__(self, args, **kwargs):
        if not self.actions:
            raise AssertionError('Unexpected fake curl process')
        process = self.actions.popleft()
        self.calls.append((args, kwargs, process))
        return process


class FetchBraviCatalogTests(unittest.TestCase):
    def assert_error(self, instance, code):
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.code, code)
        self.assertEqual(str(raised.exception), code)
        for secret in (USER, PASSWORD, ACCESS, REFRESH):
            self.assertNotIn(secret, json.dumps(raised.exception.report()))
        return raised.exception

    def test_complete_pagination_preserves_every_source_field_and_page_bytes(self):
        rows = [item(n) for n in range(1001)]
        rows[0]['unknown_provider_fields'] = {'leading': '000012', 'empty': '',
                                               'null': None, 'nested': [False, 3.5]}
        rows[-1].pop('manufacturer_eng_name')
        first = b' \n' + json.dumps(page(rows[:1000], total=1001,
                                       future_page_metadata={'field': '원문'}), ensure_ascii=False, indent=1).encode() + b'\n '
        second = json.dumps(page(rows[1000:], total=1001, offset=1000), ensure_ascii=True).encode()
        instance, opener, delays = client([Response(raw=first), Response(raw=second)])
        archived, manifest = instance.collect()
        data = json.loads(archived)
        self.assertEqual(data['total'], 1001)
        self.assertEqual(data['pages'][0]['items'], rows[:1000])
        self.assertEqual(data['pages'][1]['items'], rows[1000:])
        self.assertIn(first, archived)
        self.assertIn(second, archived)
        self.assertEqual(data['pages'][0]['future_page_metadata'], {'field': '원문'})
        self.assertEqual(manifest['uniqueIdentityCount'], 1001)
        self.assertEqual(manifest['pageCount'], 2)
        self.assertEqual(manifest['raw']['sha256'], hashlib.sha256(archived).hexdigest())
        self.assertEqual(manifest['pages'][0]['sha256'], hashlib.sha256(first).hexdigest())
        self.assertEqual(manifest['pages'][1]['sha256'], hashlib.sha256(second).hexdigest())
        self.assertFalse(manifest['upstreamTransactionalSnapshotGuaranteed'])
        self.assertEqual(delays, [])
        self.assertEqual([request.full_url for request, _ in opener.requests], [
            bravi.ORIGIN + '/auth/login', bravi.ORIGIN + '/catalog-flat?limit=1000&offset=0',
            bravi.ORIGIN + '/catalog-flat?limit=1000&offset=1000'])
        self.assertTrue(all(0 < timeout <= 30 for _, timeout in opener.requests))
        for secret in (USER, PASSWORD, ACCESS, REFRESH):
            self.assertNotIn(secret.encode(), archived)
            self.assertNotIn(secret, json.dumps(manifest))

    def test_login_form_and_bearer_are_sent_only_to_the_fixed_https_origin(self):
        instance, opener, _ = client([Response(page([item()]))])
        instance.collect()
        login, catalog = [request for request, _ in opener.requests]
        self.assertEqual(login.get_method(), 'POST')
        form = urllib.parse.parse_qs(login.data.decode(), keep_blank_values=True)
        self.assertEqual(form, {'username': [USER], 'password': [PASSWORD],
                                'grant_type': ['password'], 'scope': ['']})
        self.assertIsNone(login.get_header('Authorization'))
        self.assertEqual(catalog.get_method(), 'GET')
        self.assertEqual(catalog.get_header('Authorization'), 'Bearer ' + ACCESS)
        self.assertNotIn('Authorization', catalog.headers)
        self.assertEqual(catalog.unredirected_hdrs['Authorization'], 'Bearer ' + ACCESS)
        self.assertEqual(catalog.get_header('Accept-encoding'), 'identity')

    def test_tls_verification_remains_enabled_and_redirect_handler_never_returns_a_request(self):
        opener = bravi.make_opener()
        contexts = [handler._context for handler in opener.handlers if hasattr(handler, '_context')]
        self.assertTrue(contexts)
        self.assertTrue(all(context.verify_mode == ssl.CERT_REQUIRED and context.check_hostname for context in contexts))
        handler = bravi.NoRedirects()
        for status in (301, 302, 303, 307, 308):
            with self.assertRaises(bravi.BraviError) as raised:
                handler.redirect_request(None, None, status, '', {}, 'https://attacker.invalid/' + ACCESS)
            self.assertEqual(raised.exception.code, 'BRAVI_REDIRECT_REJECTED')

    def test_http_redirects_are_not_retried_or_forwarded(self):
        for status in (301, 302, 307, 308):
            with self.subTest(status=status):
                instance, opener, delays = client([http_error(status, Location='https://attacker.invalid/')])
                self.assert_error(instance, 'BRAVI_REDIRECT_REJECTED')
                self.assertEqual(len(opener.requests), 2)
                self.assertEqual(delays, [])

    def test_an_unexpected_response_origin_is_rejected_before_reading_or_archiving(self):
        response = Response(page([item()]), url='https://attacker.invalid/catalog-flat')
        instance, opener, _ = client([response])
        self.assert_error(instance, 'BRAVI_RESPONSE_ORIGIN_INVALID')
        self.assertEqual(response.reads, 0)
        self.assertTrue(response.closed)
        self.assertEqual(len(opener.requests), 2)

    def test_bad_tokens_never_reach_a_catalog_request(self):
        changes = [{'access_token': ''}, {'access_token': 'Bearer\r\n' + ACCESS},
                   {'access_token': '공백'}, {'token_type': 'Basic'},
                   {'expires_in': True}, {'expires_in': 0}, {'refresh_token': None}]
        invalid = [token(**value) for value in changes]
        value = token(); del value['refresh_token']; invalid.append(value)
        for value in invalid:
            with self.subTest(value=list(value)):
                instance, opener, _ = client([Response(value)], login=False)
                self.assert_error(instance, 'BRAVI_TOKEN_INVALID')
                self.assertEqual(len(opener.requests), 1)

    def test_one_expired_bearer_is_reauthenticated_without_using_refresh_token(self):
        replacement = 'synthetic.replacement-access'
        instance, opener, _ = client([http_error(401), Response(token(access_token=replacement)),
                                      Response(page([item()]))])
        _, manifest = instance.collect()
        self.assertEqual(manifest['http']['reauthentications'], 1)
        self.assertEqual(len(opener.requests), 4)
        self.assertEqual(opener.requests[1][0].get_header('Authorization'), 'Bearer ' + ACCESS)
        self.assertEqual(opener.requests[3][0].get_header('Authorization'), 'Bearer ' + replacement)
        posts = [request for request, _ in opener.requests if request.get_method() == 'POST']
        self.assertEqual(len(posts), 2)
        self.assertTrue(all(REFRESH.encode() not in request.data for request in posts))

    def test_reauthentication_limit_is_global_across_all_pages(self):
        rows = [item(n) for n in range(1000)]
        instance, opener, _ = client([http_error(401), Response(token(access_token='replacement')),
                                      Response(page(rows, total=1001)), http_error(401)])
        self.assert_error(instance, 'BRAVI_REAUTH_EXHAUSTED')
        self.assertEqual(len(opener.requests), 5)
        self.assertEqual(sum(request.get_method() == 'POST' for request, _ in opener.requests), 2)

    def test_forbidden_and_non_retryable_statuses_do_not_reauthenticate(self):
        for status in (400, 403, 404, 422):
            with self.subTest(status=status):
                instance, opener, delays = client([http_error(status)])
                result = self.assert_error(instance, 'BRAVI_HTTP_ERROR')
                self.assertEqual(result.status, status)
                self.assertEqual(len(opener.requests), 2)
                self.assertEqual(delays, [])

    def test_rate_limit_and_server_failures_retry_only_a_bounded_number_of_times(self):
        instance, opener, delays = client([http_error(429, **{'Retry-After': '9999999'}),
                                           http_error(503), Response(page([item()]))])
        _, manifest = instance.collect()
        self.assertEqual(delays, [10, 2])
        self.assertEqual(manifest['http']['retries'], 2)
        self.assertEqual(len(opener.requests), 4)
        self.assertEqual(len({request.full_url for request, _ in opener.requests[1:]}), 1)

    def test_retry_after_dates_and_negative_values_stay_within_delay_bounds(self):
        future = 'Thu, 10 Dec 2026 04:00:00 GMT'
        instance, _, delays = client([http_error(429, **{'Retry-After': future}),
                                       http_error(429, **{'Retry-After': 'Thu, 10 Dec 2026 02:00:00 GMT'}),
                                       Response(page([item()]))])
        instance.collect()
        self.assertEqual(delays, [10, 0])

    def test_exhausted_retries_never_expose_the_upstream_error_message_or_body(self):
        instance, opener, delays = client([http_error(503) for _ in range(3)])
        error = self.assert_error(instance, 'BRAVI_RETRY_EXHAUSTED')
        self.assertEqual(error.report(), {'ok': False, 'code': 'BRAVI_RETRY_EXHAUSTED',
                                           'httpStatus': 503, 'stage': 'catalog'})
        self.assertEqual(len(opener.requests), 4)
        self.assertEqual(delays, [1, 2])

    def test_transport_failures_are_bounded_and_sanitized(self):
        instance, opener, delays = client([urllib.error.URLError(PASSWORD + ACCESS) for _ in range(3)])
        self.assert_error(instance, 'BRAVI_NETWORK_UNAVAILABLE')
        self.assertEqual(len(opener.requests), 4)
        self.assertEqual(delays, [1, 2])

    def test_total_offset_limit_and_integer_types_are_verified_on_every_page(self):
        invalid = [page([item()], total=True), page([item()], offset=True),
                   page([item()], total=-1), page([item()], offset=1),
                   page([item()], limit=100), page([item()], limit='1000')]
        for value in invalid:
            with self.subTest(value={k: v for k, v in value.items() if k != 'items'}):
                instance, _, _ = client([Response(value)])
                self.assert_error(instance, 'BRAVI_PAGE_INVALID')

    def test_drifting_totals_are_not_silently_combined_into_a_snapshot(self):
        rows = [item(n) for n in range(1000)]
        instance, _, _ = client([Response(page(rows, total=1001)),
                                 Response(page([item(1000)], total=1002, offset=1000))])
        self.assert_error(instance, 'BRAVI_TOTAL_CHANGED')

    def test_short_empty_and_excess_pages_cannot_publish_partial_data(self):
        variants = [page([], total=1), page([item()], total=1001),
                    page([item(1), item(2)], total=1)]
        for value in variants:
            instance, _, _ = client([Response(value)])
            self.assert_error(instance, 'BRAVI_PAGE_INCOMPLETE')
        instance, _, _ = client([Response(page([]))])
        self.assert_error(instance, 'BRAVI_EMPTY_CATALOG')

    def test_exact_duplicate_and_conflicting_six_code_identities_both_fail(self):
        first = item()
        for second, code in [(dict(first), 'BRAVI_DUPLICATE_IDENTITY'),
                             ({**first, 'model_value': '변경된 차명'}, 'BRAVI_IDENTITY_CONFLICT'),
                             ({**first, 'listing_count': 7}, 'BRAVI_IDENTITY_CONFLICT')]:
            instance, _, _ = client([Response(page([first, second]))])
            self.assert_error(instance, code)

    def test_duplicate_detection_also_covers_different_pages(self):
        rows = [item(n) for n in range(1000)]
        instance, _, _ = client([Response(page(rows, total=1001)),
                                 Response(page([rows[0]], total=1001, offset=1000))])
        self.assert_error(instance, 'BRAVI_DUPLICATE_IDENTITY')

    def test_contract_types_are_validated_without_inventing_missing_english_fields(self):
        valid = item(badge_group_code=None, badge_group_value=None, badge_code=None,
                     badge_value=None, badge_detail_code=None, badge_detail_value=None,
                     listing_count=-1, future_field={'keep': ['0001', None]})
        del valid['manufacturer_eng_name']
        instance, _, _ = client([Response(page([valid]))])
        raw, _ = instance.collect()
        self.assertEqual(json.loads(raw)['pages'][0]['items'][0], valid)
        for change in ({'manufacturer_code': 1}, {'model_value': ''},
                       {'badge_code': 2}, {'manufacturer_eng_name': 3}, {'listing_count': True}):
            instance, _, _ = client([Response(page([item(**change)]))])
            self.assert_error(instance, 'BRAVI_ITEM_INVALID')

    def test_duplicate_json_keys_non_finite_numbers_invalid_utf8_and_surrogates_fail(self):
        variants = [(b'{"items":[],"total":0,"total":1,"limit":1000,"offset":0}', 'BRAVI_DUPLICATE_JSON_KEY'),
                    (b'{"extra":NaN}', 'BRAVI_JSON_INVALID'),
                    (b'\xff', 'BRAVI_JSON_INVALID'),
                    (b'{"extra":"\\ud800"}', 'BRAVI_JSON_INVALID')]
        for raw, code in variants:
            instance, _, _ = client([Response(raw=raw)])
            self.assert_error(instance, code)

    def test_declared_and_streaming_size_bounds_close_the_response(self):
        for length in (True, False):
            response = Response(raw=b' ' * 101, length=length)
            instance, _, _ = client([response])
            with mock.patch.object(bravi, 'MAX_PAGE_BYTES', 100):
                self.assert_error(instance, 'BRAVI_RESPONSE_SIZE_LIMIT')
            self.assertTrue(response.closed)
            self.assertEqual(response.reads, 0 if length else 1)

    def test_content_type_encoding_and_length_mismatch_are_not_treated_as_catalog_data(self):
        cases = [({'Content-Type': 'text/html'}, 'BRAVI_RESPONSE_TYPE_INVALID'),
                 ({'Content-Encoding': 'gzip'}, 'BRAVI_RESPONSE_ENCODING_UNSUPPORTED'),
                 ({'Content-Length': '-1'}, 'BRAVI_RESPONSE_INVALID'),
                 ({'Content-Length': '1'}, 'BRAVI_RESPONSE_LENGTH_MISMATCH')]
        for headers, code in cases:
            instance, _, _ = client([Response(page([item()]), headers=headers)])
            self.assert_error(instance, code)

    def test_record_and_total_download_bounds_fail_without_truncating_the_source(self):
        rows = [item(n) for n in range(1000)]
        first, second = Response(page(rows, total=1001)), Response(page([item(1000)], total=1001, offset=1000))
        instance, _, _ = client([first, second])
        with mock.patch.object(bravi, 'MAX_CATALOG_BYTES', len(first.raw) + len(second.raw) - 1):
            self.assert_error(instance, 'BRAVI_CATALOG_SIZE_LIMIT')
        instance, _, _ = client([Response(page(rows, total=1001))])
        with mock.patch.object(bravi, 'MAX_RECORDS', 1000):
            self.assert_error(instance, 'BRAVI_RECORD_LIMIT')

    def test_overall_deadline_prevents_unbounded_requests(self):
        moments = iter((0, 1801))
        instance, opener, _ = client([], clock=lambda: next(moments))
        self.assert_error(instance, 'BRAVI_DEADLINE_EXCEEDED')
        self.assertEqual(opener.requests, [])

    def test_atomic_export_publishes_the_pair_only_after_both_files_are_complete(self):
        instance, _, _ = client([Response(page([item()]))])
        archived, manifest = instance.collect()
        with tempfile.TemporaryDirectory() as directory:
            parent, observed = Path(directory), []
            target = parent / 'completed'
            rename = bravi.os.rename

            def inspect_then_rename(source, destination):
                self.assertFalse(target.exists())
                self.assertEqual(sorted(p.name for p in Path(source).iterdir()),
                                 ['catalog-flat.raw.json', 'manifest.json'])
                self.assertEqual((Path(source) / bravi.RAW_FILE).read_bytes(), archived)
                observed.append(True)
                return rename(source, destination)

            with mock.patch.object(bravi.os, 'rename', side_effect=inspect_then_rename):
                result = bravi.write_export(target, archived, manifest)
            self.assertTrue(result['ok'])
            self.assertEqual(observed, [True])
            self.assertEqual((target / bravi.RAW_FILE).read_bytes(), archived)
            self.assertEqual(json.loads((target / bravi.MANIFEST_FILE).read_text()), manifest)
            self.assertEqual([p.name for p in parent.iterdir()], ['completed'])
            for secret in (USER, PASSWORD, ACCESS, REFRESH):
                self.assertNotIn(secret, json.dumps(result))

    def test_failed_export_cleans_staging_and_never_replaces_a_previous_export(self):
        instance, _, _ = client([Response(page([item()]))])
        archived, manifest = instance.collect()
        with tempfile.TemporaryDirectory() as directory:
            parent, target = Path(directory), Path(directory) / 'new'
            with mock.patch.object(bravi.os, 'rename', side_effect=PermissionError(PASSWORD)):
                with self.assertRaises(bravi.BraviError) as raised:
                    bravi.write_export(target, archived, manifest)
            self.assertEqual(raised.exception.code, 'BRAVI_OUTPUT_FAILED')
            self.assertEqual(list(parent.iterdir()), [])
            bravi.write_export(target, archived, manifest)
            before = {p.name: p.read_bytes() for p in target.iterdir()}
            with self.assertRaises(bravi.BraviError) as raised:
                bravi.write_export(target, archived, manifest)
            self.assertEqual(raised.exception.code, 'BRAVI_OUTPUT_EXISTS')
            self.assertEqual({p.name: p.read_bytes() for p in target.iterdir()}, before)

    def test_changed_raw_payload_cannot_be_written_with_an_old_manifest(self):
        instance, _, _ = client([Response(page([item()]))])
        archived, manifest = instance.collect()
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'new'
            with self.assertRaises(bravi.BraviError) as raised:
                bravi.write_export(target, archived + b' ', manifest)
            self.assertEqual(raised.exception.code, 'BRAVI_EXPORT_INVALID')
            self.assertFalse(target.exists())

    def test_env_credentials_are_used_exactly_and_noninteractive_missing_values_never_prompt(self):
        self.assertEqual(bravi.credentials({'BRAVI_API_USERNAME': USER,
                                            'BRAVI_API_PASSWORD': ' ' + PASSWORD + ' '}, prompt=False),
                         (USER, ' ' + PASSWORD + ' '))
        with mock.patch.object(bravi.getpass, 'getpass', side_effect=AssertionError('No prompt allowed')):
            with self.assertRaises(bravi.BraviError) as raised:
                bravi.credentials({}, prompt=False)
        self.assertEqual(raised.exception.code, 'BRAVI_CREDENTIALS_REQUIRED')

    def test_interactive_credentials_use_masked_prompts_for_both_values(self):
        with mock.patch.object(bravi.sys.stdin, 'isatty', return_value=True), \
                mock.patch.object(bravi.getpass, 'getpass', side_effect=[USER, PASSWORD]) as prompt:
            self.assertEqual(bravi.credentials({}), (USER, PASSWORD))
        self.assertEqual(prompt.call_count, 2)
        self.assertTrue(all(USER not in call.args[0] and PASSWORD not in call.args[0]
                            for call in prompt.call_args_list))

    def test_insecure_getpass_echo_fallback_is_stopped_before_reading_credentials(self):
        def unavailable_terminal(_):
            warnings.warn('echo fallback must be rejected', bravi.getpass.GetPassWarning)
            self.fail('Echoed fallback must never read input')
        with mock.patch.object(bravi.sys.stdin, 'isatty', return_value=True), \
                mock.patch.object(bravi.getpass, 'getpass', side_effect=unavailable_terminal):
            with self.assertRaises(bravi.BraviError) as raised:
                bravi.credentials({})
        self.assertEqual(raised.exception.code, 'BRAVI_SECURE_PROMPT_UNAVAILABLE')

    def test_main_never_writes_partial_pages_and_reports_only_sanitized_codes(self):
        rows = [item(n) for n in range(1000)]
        instance, _, _ = client([Response(page(rows, total=1001)),
                                 Response(page([], total=1001, offset=1000))])
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'failed'
            stdout, stderr = io.StringIO(), io.StringIO()
            with mock.patch.object(bravi, 'credentials', return_value=(USER, PASSWORD)), \
                    mock.patch.object(bravi, 'BraviCatalogClient', return_value=instance), \
                    contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                code = bravi.main(['--output-dir', str(target), '--no-prompt'])
            self.assertEqual(code, 1)
            self.assertEqual(stdout.getvalue(), '')
            self.assertEqual(json.loads(stderr.getvalue())['code'], 'BRAVI_PAGE_INCOMPLETE')
            self.assertFalse(target.exists())
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_main_argument_and_unexpected_exception_messages_cannot_echo_credentials(self):
        for arguments, thrown, expected in [
            (['--password', PASSWORD], None, 'BRAVI_ARGUMENTS_INVALID'),
            (['--output-dir', 'new'], RuntimeError(PASSWORD + ACCESS), 'BRAVI_INTERNAL_ERROR')]:
            stdout, stderr = io.StringIO(), io.StringIO()
            with mock.patch.object(bravi, 'credentials', side_effect=thrown or AssertionError('Arguments must fail first')), \
                    contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                self.assertEqual(bravi.main(arguments), 1)
            self.assertEqual(json.loads(stderr.getvalue())['code'], expected)
            self.assertEqual(stdout.getvalue(), '')
            self.assertNotIn(PASSWORD, stderr.getvalue())
            self.assertNotIn(ACCESS, stderr.getvalue())
            self.assertNotIn('Traceback', stderr.getvalue())

    def test_main_refuses_existing_output_before_any_authentication(self):
        with tempfile.TemporaryDirectory() as directory:
            stdout, stderr = io.StringIO(), io.StringIO()
            with mock.patch.object(bravi, 'credentials', side_effect=AssertionError('No authentication needed')), \
                    contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                self.assertEqual(bravi.main(['--output-dir', directory]), 1)
            self.assertEqual(json.loads(stderr.getvalue())['code'], 'BRAVI_OUTPUT_EXISTS')


class CurlTransportTests(unittest.TestCase):
    def run_client(self, processes, **kwargs):
        factory = CurlFactory(processes)
        delays = []
        instance = bravi.BraviCatalogClient(USER, PASSWORD,
                                            opener=bravi.CurlOpener(process_factory=factory),
                                            sleep=delays.append, utcnow=lambda: NOW, **kwargs)
        return instance, factory, delays

    def test_default_curl_uses_only_stdin_config_and_does_not_inherit_api_secrets(self):
        processes = [CurlProcess(curl_wire(token())), CurlProcess(curl_wire(page([item()])))]
        instance, factory, delays = self.run_client(processes)
        with mock.patch.dict(bravi.os.environ, {'BRAVI_API_USERNAME': USER, 'BRAVI_API_PASSWORD': PASSWORD,
                                               'BRAVI_ACCESS_TOKEN': ACCESS, 'HTTPS_PROXY': 'http://synthetic-proxy.invalid:8080',
                                               'SSL_CERT_FILE': '/synthetic/ca.pem'}):
            raw, manifest = instance.collect()
        self.assertEqual(len(factory.calls), 2)
        for args, options, process in factory.calls:
            self.assertEqual(args, ['curl', '-q', '--config', '-'])
            self.assertFalse(options['shell'])
            self.assertEqual(options['stderr'], subprocess.DEVNULL)
            self.assertTrue(all(not key.upper().startswith('BRAVI_') for key in options['env']),
                            'API credentials must not enter the curl environment')
            self.assertEqual(options['env'].get('HTTPS_PROXY'), 'http://synthetic-proxy.invalid:8080')
            self.assertEqual(options['env'].get('SSL_CERT_FILE'), '/synthetic/ca.pem')
            config = process.stdin.captured.decode()
            self.assertIn('no-location\n', config)
            self.assertIn('max-redirs = 0\n', config)
            self.assertIn('proto = "=https"\n', config)
            self.assertNotIn('user-agent', config.lower())
            self.assertNotIn('insecure', config.lower())
        login_config, page_config = [process.stdin.captured.decode() for _, _, process in factory.calls]
        self.assertIn('data-raw = "username=' + USER, login_config)
        self.assertIn('password=' + PASSWORD, login_config)
        self.assertNotIn(ACCESS, login_config)
        self.assertIn('Authorization: Bearer ' + ACCESS, page_config)
        for secret in (USER, PASSWORD, ACCESS, REFRESH):
            self.assertNotIn(secret.encode(), raw)
            self.assertNotIn(secret, json.dumps(manifest))
        self.assertEqual(delays, [])

    def test_curl_config_quoting_cannot_turn_quotes_backslashes_or_controls_into_options(self):
        value = 'quote" slash\\ line\nreturn\rtab\tvertical\v'
        self.assertEqual(bravi.curl_quote(value), '"quote\\" slash\\\\ line\\nreturn\\rtab\\tvertical\\v"')
        with self.assertRaises(bravi.BraviError):
            bravi.curl_quote('nul\x00')
        access = 'quotes"and\\slashes'
        factory = CurlFactory([CurlProcess(curl_wire(token(access_token=access))), CurlProcess(curl_wire(page([item()])))])
        instance = bravi.BraviCatalogClient('user"\\\n', 'secret"\\\r\n&=@',
                                            opener=bravi.CurlOpener(process_factory=factory))
        instance.collect()
        login, catalog = [process.stdin.captured.decode() for _, _, process in factory.calls]
        self.assertIn('username=user%22%5C%0A', login)
        self.assertIn('password=secret%22%5C%0D%0A%26%3D%40', login)
        self.assertIn('Bearer quotes\\"and\\\\slashes', catalog)
        self.assertEqual(len([line for line in catalog.splitlines() if line.startswith('header =')]), 3)

    def test_curl_403_is_not_retried_or_silently_replaced_by_another_client(self):
        instance, factory, delays = self.run_client([
            CurlProcess(curl_wire(token())),
            CurlProcess(curl_wire({'detail': PASSWORD + ACCESS}, status=403)),
        ])
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.report(), {'ok': False, 'code': 'BRAVI_HTTP_ERROR',
                                                     'httpStatus': 403, 'stage': 'catalog'})
        self.assertEqual(len(factory.calls), 2)
        self.assertEqual(delays, [])
        self.assertNotIn(PASSWORD, str(raised.exception))

    def test_curl_redirect_is_not_followed_and_does_not_expose_location_metadata(self):
        instance, factory, _ = self.run_client([
            CurlProcess(curl_wire(token())),
            CurlProcess(curl_wire({}, status=302, headers={'location': 'https://attacker.invalid/' + ACCESS})),
        ])
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.code, 'BRAVI_REDIRECT_REJECTED')
        self.assertEqual(len(factory.calls), 2)
        self.assertNotIn(ACCESS, json.dumps(raised.exception.report()))

    def test_curl_streaming_response_bound_kills_an_oversized_process(self):
        large = CurlProcess(b'x' * (bravi.MAX_HEADER_BYTES + 65))
        instance, factory, _ = self.run_client([CurlProcess(curl_wire(token())), large])
        with mock.patch.object(bravi, 'MAX_PAGE_BYTES', 64):
            with self.assertRaises(bravi.BraviError) as raised:
                instance.collect()
        self.assertEqual(raised.exception.code, 'BRAVI_RESPONSE_SIZE_LIMIT')
        self.assertTrue(large.killed)
        self.assertEqual(len(factory.calls), 2)

    def test_curl_timeouts_are_killed_and_use_the_same_bounded_network_retry_policy(self):
        stuck = [CurlProcess(curl_wire(page([item()])), wait_timeout=True) for _ in range(3)]
        instance, factory, delays = self.run_client([CurlProcess(curl_wire(token())), *stuck])
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.code, 'BRAVI_NETWORK_UNAVAILABLE')
        self.assertTrue(all(process.killed for process in stuck))
        self.assertEqual(delays, [1, 2])
        self.assertEqual(len(factory.calls), 4)

    def test_curl_certificate_failures_do_not_retry_or_disable_verification(self):
        instance, factory, delays = self.run_client([CurlProcess(exit_code=60)])
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.code, 'BRAVI_TLS_VERIFICATION_FAILED')
        self.assertEqual(len(factory.calls), 1)
        self.assertEqual(delays, [])

    def test_curl_header_adapter_handles_interim_responses_and_rejects_ambiguous_headers(self):
        response = bravi.CurlResponse(curl_wire(page([item()]), prefix=b'HTTP/1.1 100 Continue\r\n\r\n'),
                                      bravi.ORIGIN + bravi.CATALOG_PATH, 10000)
        self.assertEqual(response.getcode(), 200)
        self.assertEqual(json.loads(response.read(10000))['total'], 1)
        raw = b'HTTP/2 200\r\ncontent-length: 2\r\nContent-Length: 2\r\n\r\n{}'
        with self.assertRaises(bravi.BraviError) as raised:
            bravi.CurlResponse(raw, bravi.ORIGIN, 10000)
        self.assertEqual(raised.exception.code, 'BRAVI_RESPONSE_INVALID')

    def test_curl_missing_binary_and_unknown_transport_fail_without_network(self):
        opener = bravi.CurlOpener(process_factory=mock.Mock(side_effect=FileNotFoundError(PASSWORD)))
        instance = bravi.BraviCatalogClient(USER, PASSWORD, opener=opener)
        with self.assertRaises(bravi.BraviError) as raised:
            instance.collect()
        self.assertEqual(raised.exception.code, 'BRAVI_CURL_UNAVAILABLE')
        with self.assertRaises(bravi.BraviError) as raised:
            bravi.BraviCatalogClient(USER, PASSWORD, transport='untrusted')
        self.assertEqual(raised.exception.code, 'BRAVI_TRANSPORT_INVALID')

    def test_cli_curl_selection_is_explicit_and_preserves_the_existing_urllib_default(self):
        for transport in (None, 'curl'):
            stdout, stderr = io.StringIO(), io.StringIO()
            fake = mock.Mock()
            fake.collect.side_effect = bravi.BraviError('SYNTHETIC_STOP')
            with tempfile.TemporaryDirectory() as directory, \
                    mock.patch.object(bravi, 'credentials', return_value=(USER, PASSWORD)), \
                    mock.patch.object(bravi, 'BraviCatalogClient', return_value=fake) as constructor, \
                    contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                args = ['--output-dir', str(Path(directory) / 'new')]
                if transport:
                    args += ['--transport', transport]
                self.assertEqual(bravi.main(args), 1)
                self.assertEqual(constructor.call_args.kwargs['transport'], transport or 'urllib')
            self.assertNotIn(PASSWORD, stderr.getvalue())


if __name__ == '__main__':
    unittest.main()
