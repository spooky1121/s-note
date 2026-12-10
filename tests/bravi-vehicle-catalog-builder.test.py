"""Synthetic catalog snapshots only; no network or production asset writes."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('bravi_catalog_builder', ROOT / 'scripts/build-bravi-vehicle-catalog.py')
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


def item(code='010', **overrides):
    return {
        'manufacturer_code': '001', 'manufacturer_value': '가상 제조사',
        'model_group_code': '001', 'model_group_value': '가상 차명',
        'model_code': '084', 'model_value': '가상 세부모델',
        'badge_group_code': '163019', 'badge_group_value': '가솔린 1600cc',
        'badge_code': code, 'badge_value': '가상 디럭스',
        'badge_detail_code': None, 'badge_detail_value': None,
        'manufacturer_eng_name': 'Synthetic Motors', 'model_group_eng_name': None,
        'model_eng_name': None, 'badge_group_eng_name': None,
        'badge_eng_name': None, 'badge_detail_eng_name': None,
        'listing_count': 0, **overrides,
    }


def raw(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def page(items, **overrides):
    return {'items': items, 'total': len(items), 'limit': len(items), 'offset': 0, **overrides}


class BraviBuilderTest(unittest.TestCase):
    def build(self, value, count=None):
        count = count if count is not None else len(value if isinstance(value, list) else value['items'])
        runtime, manifest, meta = BUILDER.build(raw(value), count)
        return json.loads(runtime), json.loads(manifest), runtime, meta

    def reject(self, value, count=2):
        with self.assertRaises(BUILDER.CatalogBuildError):
            BUILDER.build(raw(value), count)

    def test_stable_six_code_ids_preserve_zeroes_and_native_fields(self):
        source = item(extra={'nested': ['원형', 7, None]})
        document, manifest, runtime, _ = self.build(page([source]))
        row = document['records'][0]
        expected = 'bravi-' + hashlib.sha256(b'["001","001","084","163019","010",null]').hexdigest()[:24]
        self.assertEqual(row['id'], expected)
        self.assertEqual(row['researchId'], expected)
        self.assertEqual({k: v for k, v in row.items() if k not in ('id', 'researchId')}, source)
        self.assertEqual(manifest['sha256'], hashlib.sha256(runtime).hexdigest())
        self.assertEqual(manifest['bytes'], len(runtime))
        self.assertEqual(manifest['sourceSnapshotSha256'], hashlib.sha256(raw(page([source]))).hexdigest())

    def test_records_sort_by_stable_id_without_collapsing_same_names(self):
        a, b = item('011'), item('010', listing_count=8)
        first, _, first_bytes, _ = self.build([a, b])
        second, _, second_bytes, _ = self.build([b, a])
        self.assertEqual(first_bytes, second_bytes)
        self.assertEqual(len(first['records']), 2)
        self.assertEqual([r['id'] for r in first['records']], sorted(r['id'] for r in second['records']))
        self.assertEqual(first['counts'], {'records': 2, 'byMarket': {'KR': 2}})
        self.assertFalse(first['selectionPolicy']['legacyFallback'])

    def test_complete_fetcher_pages_include_zero_listing_rows(self):
        rows = [item(str(n).zfill(3)) for n in range(3)]
        snapshot = {'schemaVersion': 1, 'source': BUILDER.SOURCE_URL, 'pageSize': 2, 'total': 3,
                    'pages': [page(rows[:2], total=3, limit=2), page(rows[2:], total=3, limit=2, offset=2)]}
        runtime, manifest, _ = BUILDER.build(raw(snapshot), 3)
        self.assertEqual(len(json.loads(runtime)['records']), 3)
        self.assertEqual(json.loads(manifest)['sourcePageCount'], 2)

    def test_real_partial_sample_cannot_be_published_as_complete(self):
        partial = page([item('010'), item('011'), item('012')], total=14797, limit=3)
        with self.assertRaises(BUILDER.CatalogBuildError):
            BUILDER.build(raw(partial))
        with self.assertRaises(BUILDER.CatalogBuildError):
            BUILDER.build(raw(partial['items']))

    def test_missing_gapped_overlapping_reordered_and_extra_pages_reject(self):
        rows = [item(str(n).zfill(3)) for n in range(3)]
        good = {'schemaVersion': 1, 'source': BUILDER.SOURCE_URL, 'pageSize': 2, 'total': 3,
                'pages': [page(rows[:2], total=3, limit=2), page(rows[2:], total=3, limit=2, offset=2)]}
        variants = []
        for offset in (1, 3):
            value = copy.deepcopy(good); value['pages'][1]['offset'] = offset; variants.append(value)
        value = copy.deepcopy(good); value['pages'].reverse(); variants.append(value)
        value = copy.deepcopy(good); value['pages'].pop(); variants.append(value)
        value = copy.deepcopy(good); value['pages'].append(page([], total=3, limit=2, offset=3)); variants.append(value)
        value = copy.deepcopy(good); value['pages'][1]['items'] = []; variants.append(value)
        for value in variants:
            self.reject(value, 3)

    def test_changed_page_total_or_limit_rejects(self):
        good = {'schemaVersion': 1, 'source': BUILDER.SOURCE_URL, 'pageSize': 1, 'total': 2,
                'pages': [page([item('010')], total=2, limit=1), page([item('011')], total=2, limit=1, offset=1)]}
        for key, value in [('total', 3), ('limit', 2)]:
            broken = copy.deepcopy(good); broken['pages'][1][key] = value; self.reject(broken)

    def test_duplicate_or_conflicting_leaf_is_rejected_instead_of_deduplicated(self):
        self.reject([item(), item()])
        self.reject([item(), item(listing_count=9)])
        self.reject([item(), item(badge_value='다른 트림')])

    def test_parent_name_conflict_uses_full_ancestry_not_global_child_code(self):
        self.reject([item('010'), item('011', model_group_value='충돌 차명')])
        other = item('010', manufacturer_code='002', manufacturer_value='다른 가상 제조사', model_group_value='다른 차명')
        built, _, _, _ = self.build([item('010'), other])
        self.assertEqual(len(built['records']), 2)

    def test_missing_native_fields_and_invalid_null_pairs_are_rejected(self):
        for key in (*BUILDER.CODE_FIELDS, *BUILDER.VALUE_FIELDS):
            broken = item(); del broken[key]; self.reject([item('011'), broken])
        for change in [{'badge_detail_code': '001'}, {'badge_detail_value': '일치하지 않는 상세'}, {'manufacturer_code': None, 'manufacturer_value': None}]:
            self.reject([item('011'), item(**change)])

    def test_leading_zero_codes_are_strings_and_cannot_be_normalized_numbers(self):
        for value in [1, True, '', ' 001', '001\n']:
            self.reject([item('011'), item(manufacturer_code=value)])

    def test_invalid_names_metadata_and_precision_reject(self):
        for change in [{'badge_value': 'bad\nname'}, {'model_eng_name': []}, {'listing_count': -1},
                       {'listing_count': 1.5}, {'unknown_integer': 9007199254740992}, {'badge_value': '\ud800'}]:
            with self.assertRaises((BUILDER.CatalogBuildError, UnicodeError)):
                BUILDER.build(raw([item('011'), item(**change)]), 2)

    def test_unknown_fields_and_labels_above_old_manual_caps_are_not_truncated(self):
        source = item(badge_value='가' * 101, unknown_metadata={'a': [True, None, 1.25]})
        document, manifest, _, _ = self.build([source])
        self.assertEqual(document['records'][0]['badge_value'], source['badge_value'])
        self.assertEqual(manifest['labelMaxLengths']['badge_value'], 101)
        self.assertEqual(document['records'][0]['unknown_metadata'], source['unknown_metadata'])

    def test_source_schema_and_reserved_fields_reject(self):
        with self.assertRaises(BUILDER.CatalogBuildError):
            BUILDER.build(raw([item()]), 50001)
        snapshot = {'schemaVersion': 1, 'source': 'https://unrelated.example/catalog-flat', 'pageSize': 2,
                    'total': 2, 'pages': [page([item('010'), item('011')])]}
        self.reject(snapshot)
        for key in ('id', 'researchId'):
            self.reject([item('011'), item(**{key: 'preexisting'})])

    def test_duplicate_json_keys_and_non_finite_numbers_reject(self):
        with self.assertRaises(BUILDER.CatalogBuildError):
            BUILDER.build(b'{"items":[],"items":[],"total":2,"limit":2,"offset":0}', 2)
        for token in (b'NaN', b'Infinity', b'-Infinity'):
            with self.assertRaises(BUILDER.CatalogBuildError):
                BUILDER.build(b'[' + token + b']', 1)

    def test_native_tab_is_preserved_while_display_identity_normalizes_whitespace(self):
        first = item('010', manufacturer_value=' 가상\t제조사 ', badge_value='4.0 TFSI 콰트로 아반트\t퍼포먼스')
        second = item('011', manufacturer_value='가상 제조사')
        document, _manifest, _runtime, _meta = self.build([first, second])
        by_code = {row['badge_code']: row for row in document['records']}
        self.assertEqual(by_code['010']['badge_value'], first['badge_value'])
        self.assertEqual(by_code['010']['manufacturer_value'], first['manufacturer_value'])
        self.assertEqual(BUILDER.display_name(first['badge_value']), '4.0 TFSI 콰트로 아반트 퍼포먼스')
        for forbidden in ('\x00', '\r', '\n', '\x08', '\x0b', '\x7f'):
            self.reject([item('010', badge_value='금지' + forbidden + '문자'), item('011')])

    def test_second_publication_replace_failure_restores_previous_pair_and_existence(self):
        for previous_runtime, previous_manifest in [(None, None), (b'old runtime', None),
                                                     (None, b'old manifest'), (b'old runtime', b'old manifest')]:
            for interruption in (OSError, KeyboardInterrupt, SystemExit):
              for fail_after_replace in (False, True):
                with self.subTest(runtime=previous_runtime is not None, manifest=previous_manifest is not None,
                                  interruption=interruption.__name__, fail_after_replace=fail_after_replace), tempfile.TemporaryDirectory() as temporary:
                    directory = Path(temporary)
                    output, manifest = directory / 'runtime.json', directory / 'manifest.json'
                    if previous_runtime is not None:
                        output.write_bytes(previous_runtime)
                    if previous_manifest is not None:
                        manifest.write_bytes(previous_manifest)
                    original_replace = BUILDER.os.replace
                    calls = []

                    def interrupted_replace(source, destination):
                        calls.append((source, destination))
                        if len(calls) == 2:
                            if fail_after_replace:
                                original_replace(source, destination)
                            raise interruption('synthetic second-rename interruption')
                        return original_replace(source, destination)

                    with mock.patch.object(BUILDER.os, 'replace', side_effect=interrupted_replace):
                        with self.assertRaises(interruption):
                            BUILDER.publish(output, manifest, b'new runtime', b'new manifest')
                    for path, expected in [(output, previous_runtime), (manifest, previous_manifest)]:
                        self.assertEqual(path.exists(), expected is not None)
                        if expected is not None:
                            self.assertEqual(path.read_bytes(), expected)
                    self.assertEqual(sorted(p.name for p in directory.iterdir()),
                                     sorted(path.name for path, value in [(output, previous_runtime), (manifest, previous_manifest)] if value is not None))

    def test_cli_failure_preserves_existing_outputs_and_creates_no_partial_assets(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            source, output, manifest = directory / 'partial.json', directory / 'runtime.json', directory / 'manifest.json'
            source.write_bytes(raw(page([item()], total=14797, limit=1)))
            output.write_bytes(b'previous runtime'); manifest.write_bytes(b'previous manifest')
            run = subprocess.run([sys.executable, str(ROOT / 'scripts/build-bravi-vehicle-catalog.py'), str(source),
                                  '--output', str(output), '--manifest-output', str(manifest)], capture_output=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertEqual(output.read_bytes(), b'previous runtime')
            self.assertEqual(manifest.read_bytes(), b'previous manifest')
            self.assertEqual(sorted(p.name for p in directory.iterdir()), ['manifest.json', 'partial.json', 'runtime.json'])


if __name__ == '__main__':
    unittest.main()
