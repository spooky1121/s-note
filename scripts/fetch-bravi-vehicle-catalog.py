#!/usr/bin/env python3
"""Archive a complete Bravi catalog snapshot without changing S-NOTE runtime data.

Credentials come only from BRAVI_API_USERNAME / BRAVI_API_PASSWORD or masked
interactive prompts. Login replies, tokens and credentials are never archived
or logged. HTTPS certificate checks remain enabled and redirects are rejected.

Use a NEW --output-dir. Only a successful, fully validated collection publishes
catalog-flat.raw.json and manifest.json together through a directory rename.
Each original catalog page's UTF-8 JSON bytes are embedded unchanged in `pages`.
Offset pagination cannot promise a provider-side transactional snapshot; the
manifest records the checks that can actually be established by this API.
"""
from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import getpass
import hashlib
import http.client
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
import warnings

ORIGIN = 'https://api2.bravi.co.kr'
LOGIN_PATH = '/auth/login'
CATALOG_PATH = '/catalog-flat'
PAGE_SIZE = 1000
MAX_ATTEMPTS = 3
MAX_RETRY_DELAY = 10.0
REQUEST_TIMEOUT = 30.0
COLLECTION_TIMEOUT = 1800.0
MAX_AUTH_BYTES = 256 * 1024
MAX_PAGE_BYTES = 16 * 1024 * 1024
MAX_CATALOG_BYTES = 256 * 1024 * 1024
MAX_RECORDS = 500_000
MAX_JSON_DEPTH = 64
MAX_HEADER_BYTES = 64 * 1024
IDENTITY_FIELDS = ('manufacturer_code', 'model_group_code', 'model_code',
                   'badge_group_code', 'badge_code', 'badge_detail_code')
REQUIRED_FIELDS = ('manufacturer_code', 'manufacturer_value',
                   'model_group_code', 'model_group_value',
                   'model_code', 'model_value')
NULLABLE_FIELDS = ('badge_group_code', 'badge_group_value', 'badge_code',
                   'badge_value', 'badge_detail_code', 'badge_detail_value')
RAW_FILE = 'catalog-flat.raw.json'
MANIFEST_FILE = 'manifest.json'


class BraviError(Exception):
    """Only locally defined codes and an optional numeric HTTP status escape."""

    def __init__(self, code: str, *, status: int | None = None, stage: str | None = None):
        super().__init__(code)
        self.code = code
        self.status = status if type(status) is int and 100 <= status <= 599 else None
        self.stage = stage

    def report(self) -> dict[str, Any]:
        result: dict[str, Any] = {'ok': False, 'code': self.code}
        if self.status is not None:
            result['httpStatus'] = self.status
        if self.stage in ('login', 'catalog', 'validation', 'output'):
            result['stage'] = self.stage
        return result


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Reject even same-origin redirects. A bearer or login form must never
        # be forwarded to a destination chosen by an upstream response.
        raise BraviError('BRAVI_REDIRECT_REJECTED', status=code)


def make_opener():
    context = ssl.create_default_context()
    return urllib.request.build_opener(NoRedirects(), urllib.request.HTTPSHandler(context=context))


def curl_quote(value: str):
    if type(value) is not str or '\x00' in value:
        raise BraviError('BRAVI_CURL_CONFIG_INVALID')
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"').replace(
        '\r', '\\r').replace('\n', '\\n').replace('\t', '\\t').replace('\v', '\\v') + '"'


class CurlResponse:
    def __init__(self, raw, url, maximum):
        position = 0
        while True:
            boundary = raw.find(b'\r\n\r\n', position)
            separator = 4
            if boundary < 0:
                boundary, separator = raw.find(b'\n\n', position), 2
            if boundary < 0 or boundary + separator > MAX_HEADER_BYTES:
                raise BraviError('BRAVI_RESPONSE_INVALID')
            block = raw[position:boundary]
            lines = block.splitlines()
            if not lines or not re.fullmatch(rb'HTTP/(?:1\.[01]|2|3) [1-5][0-9]{2}(?:[ \t].*)?', lines[0]):
                raise BraviError('BRAVI_RESPONSE_INVALID')
            status = int(lines[0].split(b' ', 2)[1])
            position = boundary + separator
            if 100 <= status <= 199:
                continue
            self.headers = http.client.parse_headers(io.BytesIO(b'\r\n'.join(lines[1:]) + b'\r\n\r\n'))
            if any(len(self.headers.get_all(name, [])) > 1 for name in ('Content-Length', 'Content-Type', 'Content-Encoding')):
                raise BraviError('BRAVI_RESPONSE_INVALID')
            body = raw[position:]
            if len(body) > maximum:
                raise BraviError('BRAVI_RESPONSE_SIZE_LIMIT')
            self._body, self._status, self._url = io.BytesIO(body), status, url
            break

    def read(self, size):
        return self._body.read(size)

    def getcode(self):
        return self._status

    def geturl(self):
        return self._url

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self._body.close()


class CurlOpener:
    """Ordinary curl transport; no UA replacement, redirects or insecure TLS."""

    def __init__(self, *, process_factory=None, clock=time.monotonic):
        self._process = process_factory or subprocess.Popen
        self._clock = clock

    def open(self, request, timeout):
        url = request.full_url
        parts = urllib.parse.urlsplit(url)
        method = request.get_method()
        if (not _same_origin(url) or not url.startswith(ORIGIN + '/')
                or not (method == 'POST' and parts.path == LOGIN_PATH and not parts.query
                        or method == 'GET' and parts.path == CATALOG_PATH and parts.query)):
            raise BraviError('BRAVI_REQUEST_INVALID')
        if not isinstance(timeout, (int, float)) or not math.isfinite(timeout) or timeout <= 0:
            raise BraviError('BRAVI_REQUEST_INVALID')
        maximum = MAX_AUTH_BYTES if method == 'POST' else MAX_PAGE_BYTES
        options = ['silent', 'include', 'suppress-connect-headers', 'globoff', 'no-location',
                   'max-redirs = 0', 'proto = "=https"', 'proto-redir = "=https"',
                   'url = ' + curl_quote(url), 'request = ' + curl_quote(method),
                   'connect-timeout = ' + curl_quote(str(timeout)),
                   'max-time = ' + curl_quote(str(timeout)),
                   'max-filesize = ' + curl_quote(str(maximum))]
        for name, value in request.header_items():
            if (not re.fullmatch(r"[A-Za-z0-9!#$%&'*+.^_`|~-]+", name)
                    or any(ord(char) < 32 or ord(char) > 126 for char in value)):
                raise BraviError('BRAVI_CURL_CONFIG_INVALID')
            options.append('header = ' + curl_quote(name + ': ' + value))
        if request.data is not None:
            try:
                options.append('data-raw = ' + curl_quote(request.data.decode('utf-8')))
            except (AttributeError, UnicodeError):
                raise BraviError('BRAVI_CURL_CONFIG_INVALID') from None
        config = ('\n'.join(options) + '\n').encode('utf-8')
        # Keep the normal proxy / CA environment. API credentials may exist in
        # the parent Python process, but must not be inherited by curl.
        env = {key: value for key, value in os.environ.items() if not key.upper().startswith('BRAVI_')}
        try:
            process = self._process(['curl', '-q', '--config', '-'], shell=False, close_fds=True,
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, env=env)
        except OSError:
            raise BraviError('BRAVI_CURL_UNAVAILABLE') from None
        expired, write_failed = threading.Event(), threading.Event()
        deadline = self._clock() + timeout

        def kill():
            try:
                if process.poll() is None:
                    process.kill()
            except OSError:
                pass

        def timed_out():
            expired.set()
            kill()

        def write_config():
            try:
                process.stdin.write(config)
                process.stdin.close()
            except (OSError, ValueError):
                write_failed.set()

        timer = threading.Timer(timeout, timed_out)
        timer.daemon = True
        writer = threading.Thread(target=write_config, daemon=True)
        chunks, size = [], 0
        timer.start()
        writer.start()
        try:
            while True:
                chunk = process.stdout.read(min(64 * 1024, maximum + MAX_HEADER_BYTES + 1 - size))
                if not chunk:
                    break
                size += len(chunk)
                if size > maximum + MAX_HEADER_BYTES:
                    raise BraviError('BRAVI_RESPONSE_SIZE_LIMIT')
                chunks.append(chunk)
            try:
                code = process.wait(timeout=max(0.001, deadline - self._clock()))
            except subprocess.TimeoutExpired:
                expired.set()
                raise TimeoutError('BRAVI_CURL_TIMEOUT') from None
            writer.join(timeout=min(1.0, timeout))
            if expired.is_set() or writer.is_alive() or code == 28:
                raise TimeoutError('BRAVI_CURL_TIMEOUT')
            if code == 63:
                raise BraviError('BRAVI_RESPONSE_SIZE_LIMIT')
            if code == 47:
                raise BraviError('BRAVI_REDIRECT_REJECTED')
            if code in (51, 60):
                raise BraviError('BRAVI_TLS_VERIFICATION_FAILED')
            if code != 0 or write_failed.is_set():
                raise urllib.error.URLError('BRAVI_CURL_TRANSPORT_FAILED')
            return CurlResponse(b''.join(chunks), url, maximum)
        finally:
            timer.cancel()
            kill()
            try:
                process.wait(timeout=2)
            except (OSError, subprocess.TimeoutExpired):
                pass
            process.stdout.close()
            writer.join(timeout=min(1.0, timeout))


def _pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise BraviError('BRAVI_DUPLICATE_JSON_KEY', stage='validation')
        result[key] = value
    return result


def _invalid_constant(_):
    raise BraviError('BRAVI_JSON_INVALID', stage='validation')


def _json_tree(value: Any, depth: int = 0):
    if depth > MAX_JSON_DEPTH:
        raise BraviError('BRAVI_JSON_DEPTH_LIMIT', stage='validation')
    if value is None or type(value) in (bool, int):
        return
    if type(value) is float:
        if not math.isfinite(value):
            raise BraviError('BRAVI_JSON_INVALID', stage='validation')
        return
    if type(value) is str:
        if any(0xD800 <= ord(char) <= 0xDFFF for char in value):
            raise BraviError('BRAVI_JSON_INVALID', stage='validation')
        return
    if type(value) is list:
        for item in value:
            _json_tree(item, depth + 1)
        return
    if type(value) is dict:
        for key, item in value.items():
            _json_tree(key, depth + 1)
            _json_tree(item, depth + 1)
        return
    raise BraviError('BRAVI_JSON_INVALID', stage='validation')


def decode_json(raw: bytes):
    try:
        value = json.loads(raw.decode('utf-8'), object_pairs_hook=_pairs,
                           parse_constant=_invalid_constant)
        _json_tree(value)
        return value
    except BraviError:
        raise
    except (ValueError, UnicodeError, RecursionError):
        raise BraviError('BRAVI_JSON_INVALID', stage='validation') from None


def _integer(value, *, minimum=0):
    return type(value) is int and value >= minimum


def validate_item(item: Any):
    if type(item) is not dict:
        raise BraviError('BRAVI_ITEM_INVALID', stage='validation')
    for field in REQUIRED_FIELDS:
        if type(item.get(field)) is not str or not item[field].strip():
            raise BraviError('BRAVI_ITEM_INVALID', stage='validation')
    for field in NULLABLE_FIELDS:
        if field in item and item[field] is not None and type(item[field]) is not str:
            raise BraviError('BRAVI_ITEM_INVALID', stage='validation')
    for field, value in item.items():
        if field.endswith('_eng_name') and value is not None and type(value) is not str:
            raise BraviError('BRAVI_ITEM_INVALID', stage='validation')
    if 'listing_count' in item and item['listing_count'] is not None and type(item['listing_count']) is not int:
        raise BraviError('BRAVI_ITEM_INVALID', stage='validation')
    # All unknown fields remain untouched; this function never normalizes,
    # truncates, deduplicates or drops a provider record.
    return tuple(item.get(field) for field in IDENTITY_FIELDS)


def _same_origin(url: str):
    try:
        parts = urllib.parse.urlsplit(url)
        return (parts.scheme == 'https' and parts.hostname == 'api2.bravi.co.kr'
                and parts.port in (None, 443) and not parts.username
                and not parts.password and not parts.fragment)
    except (ValueError, TypeError):
        return False


class BraviCatalogClient:
    def __init__(self, username: str, password: str, *, opener=None, transport='urllib',
                 sleep=time.sleep, clock=time.monotonic, utcnow=None):
        if (type(username) is not str or type(password) is not str or not username
                or not password or len(username) > 4096 or len(password) > 4096
                or '\x00' in username or '\x00' in password):
            raise BraviError('BRAVI_CREDENTIALS_INVALID', stage='login')
        self._username, self._password = username, password
        self._token = None
        if transport not in ('urllib', 'curl'):
            raise BraviError('BRAVI_TRANSPORT_INVALID')
        self._opener = opener if opener is not None else CurlOpener() if transport == 'curl' else make_opener()
        self._sleep, self._clock = sleep, clock
        self._utcnow = utcnow or (lambda: dt.datetime.now(dt.timezone.utc))
        self._deadline = None
        self._requests = self._retries = self._reauthentications = 0

    def _remaining(self):
        remaining = self._deadline - self._clock()
        if remaining <= 0:
            raise BraviError('BRAVI_DEADLINE_EXCEEDED')
        return remaining

    def _delay(self, attempt, retry_after):
        delay = min(MAX_RETRY_DELAY, float(2 ** attempt))
        if isinstance(retry_after, str):
            try:
                if retry_after.strip().isdigit():
                    delay = float(int(retry_after.strip()))
                else:
                    when = email.utils.parsedate_to_datetime(retry_after)
                    if when.tzinfo is None:
                        when = when.replace(tzinfo=dt.timezone.utc)
                    delay = (when - self._utcnow()).total_seconds()
            except (ValueError, TypeError, OverflowError):
                pass
        delay = min(MAX_RETRY_DELAY, max(0.0, delay))
        if delay >= self._remaining():
            raise BraviError('BRAVI_DEADLINE_EXCEEDED')
        self._retries += 1
        self._sleep(delay)

    def _read(self, response, maximum):
        declared = response.headers.get('Content-Length')
        if declared is not None:
            if not isinstance(declared, str) or not declared.isascii() or not declared.isdigit():
                raise BraviError('BRAVI_RESPONSE_INVALID')
            try:
                too_large = int(declared) > maximum
            except ValueError:
                too_large = True
            if too_large:
                raise BraviError('BRAVI_RESPONSE_SIZE_LIMIT')
        encoding = response.headers.get('Content-Encoding', '').strip().lower()
        if encoding not in ('', 'identity'):
            raise BraviError('BRAVI_RESPONSE_ENCODING_UNSUPPORTED')
        content_type = response.headers.get('Content-Type', '').split(';', 1)[0].strip().lower()
        if content_type != 'application/json' and not (content_type.startswith('application/') and content_type.endswith('+json')):
            raise BraviError('BRAVI_RESPONSE_TYPE_INVALID')
        chunks, size = [], 0
        while True:
            self._remaining()
            chunk = response.read(min(64 * 1024, maximum + 1 - size))
            if not chunk:
                break
            if not isinstance(chunk, bytes):
                raise BraviError('BRAVI_RESPONSE_INVALID')
            size += len(chunk)
            if size > maximum:
                raise BraviError('BRAVI_RESPONSE_SIZE_LIMIT')
            chunks.append(chunk)
        if declared is not None and size != int(declared):
            raise BraviError('BRAVI_RESPONSE_LENGTH_MISMATCH')
        return b''.join(chunks)

    def _request(self, path, *, body=None, authenticated=False):
        if path != LOGIN_PATH and not path.startswith(CATALOG_PATH + '?'):
            raise BraviError('BRAVI_REQUEST_INVALID')
        url = ORIGIN + path
        stage = 'catalog' if authenticated else 'login'
        for attempt in range(MAX_ATTEMPTS):
            request = urllib.request.Request(url, data=body, method='GET' if body is None else 'POST',
                                             headers={'Accept': 'application/json', 'Accept-Encoding': 'identity'})
            if body is not None:
                request.add_header('Content-Type', 'application/x-www-form-urlencoded')
            if authenticated:
                if not self._token:
                    raise BraviError('BRAVI_AUTH_REQUIRED', stage=stage)
                # An unredirected header adds a second barrier if a future
                # opener change accidentally restores ordinary redirects.
                request.add_unredirected_header('Authorization', 'Bearer ' + self._token)
            self._requests += 1
            try:
                with self._opener.open(request, timeout=min(REQUEST_TIMEOUT, self._remaining())) as response:
                    status = response.getcode()
                    if response.geturl() != url or not _same_origin(response.geturl()):
                        raise BraviError('BRAVI_RESPONSE_ORIGIN_INVALID', stage=stage)
                    if status != 200:
                        raise urllib.error.HTTPError(url, status, '', response.headers, None)
                    return self._read(response, MAX_PAGE_BYTES if authenticated else MAX_AUTH_BYTES)
            except BraviError:
                raise
            except urllib.error.HTTPError as exc:
                status, retry_after = exc.code, exc.headers.get('Retry-After') if exc.headers else None
                exc.close()
                if 300 <= status <= 399:
                    raise BraviError('BRAVI_REDIRECT_REJECTED', status=status, stage=stage) from None
                if status == 429 or 500 <= status <= 599:
                    if attempt + 1 < MAX_ATTEMPTS:
                        self._delay(attempt, retry_after)
                        continue
                    raise BraviError('BRAVI_RETRY_EXHAUSTED', status=status, stage=stage) from None
                raise BraviError('BRAVI_HTTP_ERROR', status=status, stage=stage) from None
            except (urllib.error.URLError, TimeoutError, socket.timeout, OSError,
                    http.client.HTTPException):
                if attempt + 1 < MAX_ATTEMPTS:
                    self._delay(attempt, None)
                    continue
                raise BraviError('BRAVI_NETWORK_UNAVAILABLE', stage=stage) from None
        raise BraviError('BRAVI_RETRY_EXHAUSTED', stage=stage)

    def _login(self):
        self._token = None
        body = urllib.parse.urlencode({'username': self._username, 'password': self._password,
                                      'grant_type': 'password', 'scope': ''}).encode('utf-8')
        response = decode_json(self._request(LOGIN_PATH, body=body))
        if (type(response) is not dict or type(response.get('access_token')) is not str
                or not 1 <= len(response['access_token']) <= 32768
                or any(ord(char) < 33 or ord(char) > 126 for char in response['access_token'])
                or type(response.get('refresh_token')) is not str
                or response.get('token_type') != 'bearer'
                or not _integer(response.get('expires_in'), minimum=1)):
            raise BraviError('BRAVI_TOKEN_INVALID', stage='login')
        self._token = response['access_token']

    def collect(self):
        self._deadline = self._clock() + COLLECTION_TIMEOUT
        self._requests = self._retries = self._reauthentications = 0
        started_at = self._utcnow().isoformat()
        self._login()
        pages, page_metadata, identities = [], [], {}
        offset, expected_total, downloaded = 0, None, 0
        while True:
            path = CATALOG_PATH + '?' + urllib.parse.urlencode({'limit': PAGE_SIZE, 'offset': offset})
            try:
                raw = self._request(path, authenticated=True)
            except BraviError as exc:
                if exc.status != 401 or exc.code != 'BRAVI_HTTP_ERROR':
                    raise
                if self._reauthentications >= 1:
                    raise BraviError('BRAVI_REAUTH_EXHAUSTED', status=401, stage='catalog') from None
                self._reauthentications += 1
                self._login()
                try:
                    raw = self._request(path, authenticated=True)
                except BraviError as retry_error:
                    if retry_error.status == 401:
                        raise BraviError('BRAVI_REAUTH_EXHAUSTED', status=401, stage='catalog') from None
                    raise
            downloaded += len(raw)
            if downloaded > MAX_CATALOG_BYTES:
                raise BraviError('BRAVI_CATALOG_SIZE_LIMIT', stage='validation')
            page = decode_json(raw)
            if (type(page) is not dict or type(page.get('items')) is not list
                    or not _integer(page.get('total')) or not _integer(page.get('offset'))
                    or not _integer(page.get('limit'), minimum=1)
                    or page['offset'] != offset or page['limit'] != PAGE_SIZE):
                raise BraviError('BRAVI_PAGE_INVALID', stage='validation')
            if expected_total is None:
                expected_total = page['total']
                if expected_total < 1:
                    raise BraviError('BRAVI_EMPTY_CATALOG', stage='validation')
                if expected_total > MAX_RECORDS:
                    raise BraviError('BRAVI_RECORD_LIMIT', stage='validation')
            elif page['total'] != expected_total:
                raise BraviError('BRAVI_TOTAL_CHANGED', stage='validation')
            if len(page['items']) != min(PAGE_SIZE, expected_total - offset):
                raise BraviError('BRAVI_PAGE_INCOMPLETE', stage='validation')
            for item in page['items']:
                identity = validate_item(item)
                canonical = hashlib.sha256(json.dumps(
                    item, ensure_ascii=False, sort_keys=True, separators=(',', ':'),
                    allow_nan=False).encode('utf-8')).digest()
                if identity in identities:
                    code = 'BRAVI_DUPLICATE_IDENTITY' if identities[identity] == canonical else 'BRAVI_IDENTITY_CONFLICT'
                    raise BraviError(code, stage='validation')
                identities[identity] = canonical
            pages.append(raw)
            page_metadata.append({'offset': offset, 'limit': PAGE_SIZE, 'total': expected_total,
                                  'itemCount': len(page['items']), 'bytes': len(raw),
                                  'sha256': hashlib.sha256(raw).hexdigest()})
            offset += len(page['items'])
            if offset == expected_total:
                break
        if len(identities) != expected_total:
            raise BraviError('BRAVI_CATALOG_INCOMPLETE', stage='validation')
        header = json.dumps({'schemaVersion': 1, 'source': ORIGIN + CATALOG_PATH,
                             'pageSize': PAGE_SIZE, 'total': expected_total},
                            ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        archived = header[:-1] + b',"pages":[\n' + b',\n'.join(pages) + b'\n]}\n'
        manifest = {
            'schemaVersion': 1, 'kind': 'bravi_catalog_flat_snapshot',
            'source': {'origin': ORIGIN, 'path': CATALOG_PATH},
            'startedAt': started_at, 'completedAt': self._utcnow().isoformat(),
            'requestedPageSize': PAGE_SIZE, 'recordCount': expected_total,
            'pageCount': len(pages), 'uniqueIdentityCount': len(identities),
            'identityFields': list(IDENTITY_FIELDS), 'complete': True,
            'consistencyChecks': {'fixedTotal': True, 'responseOffsetsAndLimits': True,
                                  'fullPages': True, 'uniqueCompositeIdentities': True},
            'upstreamTransactionalSnapshotGuaranteed': False,
            'raw': {'file': RAW_FILE, 'bytes': len(archived),
                    'sha256': hashlib.sha256(archived).hexdigest()},
            'pages': page_metadata,
            'http': {'requests': self._requests, 'retries': self._retries,
                     'reauthentications': self._reauthentications},
        }
        self._token = None
        return archived, manifest


def write_export(directory: Path, archived: bytes, manifest: dict):
    target = Path(directory).absolute()
    if target.exists() or target.is_symlink():
        raise BraviError('BRAVI_OUTPUT_EXISTS', stage='output')
    if (type(archived) is not bytes or type(manifest) is not dict
            or manifest.get('complete') is not True
            or manifest.get('raw') != {'file': RAW_FILE, 'bytes': len(archived),
                                       'sha256': hashlib.sha256(archived).hexdigest()}):
        raise BraviError('BRAVI_EXPORT_INVALID', stage='output')
    metadata = (json.dumps(manifest, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8')
    staging = None
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        staging = Path(tempfile.mkdtemp(prefix='.' + target.name + '.', dir=target.parent))
        for name, content in ((RAW_FILE, archived), (MANIFEST_FILE, metadata)):
            with (staging / name).open('xb') as handle:
                handle.write(content)
                handle.flush()
                os.fsync(handle.fileno())
        if target.exists() or target.is_symlink():
            raise BraviError('BRAVI_OUTPUT_EXISTS', stage='output')
        os.rename(staging, target)
        staging = None
    except BraviError:
        raise
    except OSError:
        raise BraviError('BRAVI_OUTPUT_FAILED', stage='output') from None
    finally:
        if staging is not None:
            shutil.rmtree(staging, ignore_errors=True)
    return {'ok': True, 'recordCount': manifest['recordCount'], 'pageCount': manifest['pageCount'],
            'rawSha256': manifest['raw']['sha256'], 'manifestSha256': hashlib.sha256(metadata).hexdigest()}


def credentials(environ=None, *, prompt=True):
    env = os.environ if environ is None else environ
    username, password = env.get('BRAVI_API_USERNAME'), env.get('BRAVI_API_PASSWORD')
    if not username or not password:
        if not prompt or not sys.stdin.isatty():
            raise BraviError('BRAVI_CREDENTIALS_REQUIRED', stage='login')
        try:
            with warnings.catch_warnings():
                # getpass otherwise falls back to echoed input on an unusable
                # terminal. Stop before that fallback can reveal a credential.
                warnings.simplefilter('error', getpass.GetPassWarning)
                if not username:
                    username = getpass.getpass('Bravi API 사용자 이름: ')
                if not password:
                    password = getpass.getpass('Bravi API 비밀번호: ')
        except getpass.GetPassWarning:
            raise BraviError('BRAVI_SECURE_PROMPT_UNAVAILABLE', stage='login') from None
    return username, password


class SafeArgumentParser(argparse.ArgumentParser):
    def error(self, message):
        # Unknown arguments can accidentally contain a password. Never echo them.
        raise BraviError('BRAVI_ARGUMENTS_INVALID')


def main(argv=None):
    try:
        parser = SafeArgumentParser(description=__doc__)
        parser.add_argument('--output-dir', required=True, type=Path, metavar='NEW_DIRECTORY')
        parser.add_argument('--no-prompt', action='store_true', help='환경 변수로만 인증 정보를 읽습니다.')
        parser.add_argument('--transport', choices=('urllib', 'curl'), default='urllib',
                            help='표준 HTTPS 클라이언트를 선택합니다. curl도 기본 사용자 에이전트를 유지합니다.')
        args = parser.parse_args(argv)
        if args.output_dir.exists() or args.output_dir.is_symlink():
            raise BraviError('BRAVI_OUTPUT_EXISTS', stage='output')
        username, password = credentials(prompt=not args.no_prompt)
        archived, manifest = BraviCatalogClient(username, password, transport=args.transport).collect()
        result = write_export(args.output_dir, archived, manifest)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except BraviError as exc:
        print(json.dumps(exc.report(), ensure_ascii=False), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print(json.dumps({'ok': False, 'code': 'BRAVI_CANCELLED'}), file=sys.stderr)
        return 130
    except Exception:
        # No upstream exception, URL, response body or local path is printed.
        print(json.dumps({'ok': False, 'code': 'BRAVI_INTERNAL_ERROR'}), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
