#!/usr/bin/env python3
"""Build a complete, deterministic Bravi selection catalog without network access.

Accept a complete catalog-flat Page, an items array, or the paginated snapshot
written by fetch-bravi-vehicle-catalog.py. Native provider fields are retained;
only id/researchId are added. Incomplete or inconsistent snapshots never publish.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = 'bravi-20261210-v1'
PROVIDER = 'bravi_encar_api'
SOURCE_URL = 'https://api2.bravi.co.kr/catalog-flat'
EXPECTED_TOTAL = 14797
MAX_RECORDS = 50_000
MAX_INPUT_BYTES = 256 * 1024 * 1024
MAX_SAFE_INTEGER = 9_007_199_254_740_991
CODE_FIELDS = ('manufacturer_code', 'model_group_code', 'model_code',
               'badge_group_code', 'badge_code', 'badge_detail_code')
VALUE_FIELDS = tuple(field.replace('_code', '_value') for field in CODE_FIELDS)
CODE = re.compile(r'^[A-Za-z0-9._:-]{1,80}$')
CONTROL = re.compile(r'[\x00-\x08\x0a-\x1f\x7f-\x9f]')
ES_WHITESPACE = re.compile(r'[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+')


class CatalogBuildError(ValueError):
    pass


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False).encode('utf-8')


def tuple_bytes(value):
    # Match JSON.stringify([...six native codes...]) exactly, including nulls.
    return json.dumps(list(value), ensure_ascii=False, separators=(',', ':'),
                      allow_nan=False).encode('utf-8')


def identifier(item):
    values = tuple(item[field] for field in CODE_FIELDS)
    return 'bravi-' + hashlib.sha256(tuple_bytes(values)).hexdigest()[:24]


def pairs(items):
    out = {}
    for key, value in items:
        if key in out:
            raise CatalogBuildError('duplicate JSON object field')
        out[key] = value
    return out


def reject_constant(_value):
    raise CatalogBuildError('non-finite JSON number')


def load_json(raw):
    try:
        return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs,
                          parse_constant=reject_constant)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as exc:
        raise CatalogBuildError('invalid UTF-8 JSON') from exc


def integer(value, minimum=0, maximum=MAX_SAFE_INTEGER):
    return type(value) is int and minimum <= value <= maximum


def json_safe(value, depth=0):
    if depth > 64:
        raise CatalogBuildError('JSON nesting limit exceeded')
    if value is None or type(value) is bool:
        return
    if type(value) is str:
        if len(value) > 16384 or any(0xd800 <= ord(c) <= 0xdfff for c in value):
            raise CatalogBuildError('invalid provider string')
        return
    if type(value) is int:
        if abs(value) > MAX_SAFE_INTEGER:
            raise CatalogBuildError('provider integer exceeds browser precision')
        return
    if type(value) is float:
        if not math.isfinite(value):
            raise CatalogBuildError('non-finite provider number')
        return
    if type(value) is list:
        for item in value:
            json_safe(item, depth + 1)
        return
    if type(value) is dict:
        for key, item in value.items():
            json_safe(key, depth + 1)
            json_safe(item, depth + 1)
        return
    raise CatalogBuildError('unsupported provider JSON value')


def display_name(value):
    return ES_WHITESPACE.sub(' ', value).strip(' ')


def check_item(item):
    if type(item) is not dict or 'id' in item or 'researchId' in item:
        raise CatalogBuildError('invalid provider record or reserved field')
    json_safe(item)
    for index, (code_key, value_key) in enumerate(zip(CODE_FIELDS, VALUE_FIELDS)):
        if code_key not in item or value_key not in item:
            raise CatalogBuildError('missing provider classification field')
        code, value = item[code_key], item[value_key]
        if index >= 3 and code is None and value is None:
            continue
        if type(code) is not str or not CODE.fullmatch(code):
            raise CatalogBuildError('invalid provider classification code')
        if type(value) is not str or not display_name(value) or len(value) > 2048 or CONTROL.search(value):
            raise CatalogBuildError('invalid provider classification name')
    for key, value in item.items():
        if key.endswith('_eng_name') and value is not None and type(value) is not str:
            raise CatalogBuildError('invalid provider English name')
    if 'listing_count' in item and item['listing_count'] is not None and not integer(item['listing_count']):
        raise CatalogBuildError('invalid provider listing count')


def complete_items(document, expected_total):
    if not integer(expected_total, 1, MAX_RECORDS):
        raise CatalogBuildError('invalid expected total')
    if type(document) is list:
        if len(document) != expected_total:
            raise CatalogBuildError('items array is incomplete')
        return document, 1
    if type(document) is not dict:
        raise CatalogBuildError('a complete Page or paginated snapshot is required')
    if 'pages' not in document:
        pages, page_size = [document], None
    else:
        if type(document.get('schemaVersion')) is not int or document.get('schemaVersion') != 1 or document.get('source') != SOURCE_URL:
            raise CatalogBuildError('snapshot schema or source mismatch')
        if document.get('total') != expected_total or not integer(document.get('pageSize'), 1, MAX_RECORDS):
            raise CatalogBuildError('snapshot count or page size mismatch')
        pages, page_size = document.get('pages'), document['pageSize']
        if type(pages) is not list or not pages:
            raise CatalogBuildError('snapshot pages are missing')
    items, offset = [], 0
    for ordinal, page in enumerate(pages):
        if type(page) is not dict or type(page.get('items')) is not list:
            raise CatalogBuildError('invalid snapshot page')
        if page.get('total') != expected_total or not integer(page.get('total'), 1, MAX_RECORDS):
            raise CatalogBuildError('page total changed or does not match expected total')
        if not integer(page.get('limit'), 1, MAX_RECORDS) or not integer(page.get('offset')) or page['offset'] != offset:
            raise CatalogBuildError('page offset/limit gap, overlap or order mismatch')
        if page_size is not None and page['limit'] != page_size:
            raise CatalogBuildError('page limit changed during snapshot')
        wanted = min(page['limit'], expected_total - offset)
        if wanted <= 0 or len(page['items']) != wanted:
            raise CatalogBuildError('partial page or unexpected trailing page')
        items.extend(page['items'])
        offset += len(page['items'])
        if offset == expected_total and ordinal != len(pages) - 1:
            raise CatalogBuildError('snapshot contains trailing pages')
    if offset != expected_total:
        raise CatalogBuildError('snapshot ended before its declared total')
    return items, len(pages)


def build(raw, expected_total=EXPECTED_TOTAL):
    if len(raw) > MAX_INPUT_BYTES:
        raise CatalogBuildError('snapshot byte limit exceeded')
    items, page_count = complete_items(load_json(raw), expected_total)
    records, ids, tuples, parent_names = [], {}, {}, {}
    maximums = {field: 0 for field in VALUE_FIELDS}
    for item in items:
        check_item(item)
        codes = tuple(item[field] for field in CODE_FIELDS)
        identity = identifier(item)
        if codes in tuples:
            reason = 'conflicting duplicate classification' if canonical(item) != canonical(tuples[codes]) else 'duplicate classification'
            raise CatalogBuildError(reason)
        if identity in ids:
            raise CatalogBuildError('classification ID collision')
        tuples[codes], ids[identity] = item, codes
        for index, value_field in enumerate(VALUE_FIELDS):
            value = item[value_field]
            if value is None:
                continue
            maximums[value_field] = max(maximums[value_field], len(value))
            parent = codes[:index + 1]
            if parent in parent_names and parent_names[parent] != display_name(value):
                raise CatalogBuildError('conflicting parent classification name')
            parent_names[parent] = display_name(value)
        records.append({**item, 'id': identity, 'researchId': identity})
    records.sort(key=lambda item: item['id'])
    runtime = {
        'schemaVersion': 1, 'catalogVersion': VERSION, 'provider': PROVIDER,
        'sourceUrl': SOURCE_URL,
        'counts': {'records': len(records), 'byMarket': {'KR': len(records)}},
        'selectionPolicy': {'mode': 'replace_legacy_catalog', 'allProviderRowsIncluded': True, 'legacyFallback': False},
        'recordFilteringApplied': False,
        'identity': {'idEqualsResearchId': True, 'codeFields': list(CODE_FIELDS),
                     'codeTupleEncoding': 'json-array-utf8', 'idAlgorithm': 'sha256:first24',
                     'fiveFieldDeduplication': False},
        'records': records,
    }
    runtime_bytes = canonical(runtime) + b'\n'
    manifest = {
        'schemaVersion': 1, 'catalogVersion': VERSION, 'provider': PROVIDER,
        'sourceUrl': SOURCE_URL, 'entryCount': len(records),
        'bytes': len(runtime_bytes), 'sha256': hashlib.sha256(runtime_bytes).hexdigest(),
        'sourceSnapshotSha256': hashlib.sha256(raw).hexdigest(), 'sourcePageCount': page_count,
        'identity': runtime['identity'], 'labelMaxLengths': maximums,
    }
    return runtime_bytes, canonical(manifest) + b'\n', manifest


def publish(output, manifest_output, runtime_bytes, manifest_bytes):
    if output.resolve() == manifest_output.resolve():
        raise CatalogBuildError('runtime and manifest paths must differ')
    targets = [(output, runtime_bytes), (manifest_output, manifest_bytes)]
    # Capture both old files before preparing replacements. Recovery files are
    # staged before the first rename, so rollback needs no new payload writes.
    previous = {path: path.read_bytes() if path.exists() else None for path, _ in targets}
    staged, backups = [], {}
    keep_backups = False

    def stage(path, data, kind):
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.' + path.name + '.' + kind + '.', delete=False) as handle:
            temporary = Path(handle.name)
            staged.append(temporary)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        return temporary

    try:
        replacements = []
        for path, data in targets:
            old = previous[path]
            backups[path] = stage(path, old, 'recovery') if old is not None else None
            replacements.append((stage(path, data, 'next'), path))
        try:
            for temporary, path in replacements:
                os.replace(temporary, path)
        except BaseException as original:
            recovery_errors = []
            # Restore both paths even if a failing replace already changed its
            # target before reporting an error. Missing originals stay missing.
            for path, _ in reversed(targets):
                try:
                    backup = backups[path]
                    if backup is None:
                        path.unlink(missing_ok=True)
                    else:
                        os.replace(backup, path)
                except BaseException as recovery_error:
                    recovery_errors.append(recovery_error)
            if recovery_errors:
                keep_backups = True
                raise CatalogBuildError('catalog pair recovery failed; staged recovery files retained') from original
            raise
    finally:
        retained = set(backups.values()) if keep_backups else set()
        for temporary in staged:
            if temporary not in retained:
                temporary.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path, help='Complete Page, items array or paginated snapshot JSON')
    parser.add_argument('--expected-total', type=int, default=EXPECTED_TOTAL)
    parser.add_argument('--output', type=Path, default=ROOT / 'assets/vehicle-catalog.json')
    parser.add_argument('--manifest-output', type=Path, default=ROOT / 'assets/vehicle-catalog.manifest.json')
    args = parser.parse_args(argv)
    try:
        runtime, manifest_bytes, manifest = build(args.input.read_bytes(), args.expected_total)
        publish(args.output, args.manifest_output, runtime, manifest_bytes)
    except (CatalogBuildError, OSError) as exc:
        print('CATALOG_BUILD_REJECTED: ' + str(exc), file=sys.stderr)
        return 1
    print(json.dumps({'ok': True, 'catalogVersion': VERSION, 'entryCount': manifest['entryCount'],
                      'bytes': manifest['bytes'], 'sha256': manifest['sha256'],
                      'labelMaxLengths': manifest['labelMaxLengths']}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
