#!/usr/bin/env python3
"""Verify the 2027 MOIS workbook and prepare reproducible UTF-8 JSONL for DB import.

Usage: python3 scripts/build-vehicle-prices-2027.py /path/to/2027_차량_기준가격_공식원본.xlsx
Requires Python 3.10+ and openpyxl 3.1. No network or database access.
"""
import argparse
from collections import Counter
from contextlib import ExitStack
import gzip
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unicodedata

from openpyxl import load_workbook

OUTPUT = Path(__file__).resolve().parents[1] / 'data' / 'vehicle-prices-2027'
SOURCE = {
    'year': 2027, 'notice': '행정안전부고시 제2026-87호',
    'effectiveFrom': '2027-01-01', 'effectiveTo': '2027-12-31',
    'sha256': '84b90a8484cb69bf7a7505a91884432e545c4133ff2e421583c5e33a543413e3',
    'url': 'https://www.mois.go.kr/frt/bbs/type001/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000016&nttId=132204',
}
CATEGORY = {'승용': 'passenger', '승합': 'van', '화물': 'truck', '특수': 'special', '이륜': 'motorcycle'}
ORIGIN = {'국산': 'domestic', '외산': 'imported'}
COUNTS = {'vehicles': 107586, 'modifications': 540}


def require(condition, context):
    if not condition:
        raise ValueError(context)


def key(text):
    # Same operation as the browser lookup. Keep punctuation and distinct OCR glyphs.
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text).upper())


def won(amount):
    # One cell (" 2,590") is a grouped number stored as text.
    if isinstance(amount, str) and re.fullmatch(r'[0-9]{1,3}(,[0-9]{3})+', amount.strip()):
        amount = int(amount.replace(',', '').strip())
    require(type(amount) is int and 0 < amount <= (2**53 - 1) // 1000, f'Invalid price {amount!r}')
    return amount * 1000


def classify(title, headers):
    if title.startswith('5-'):
        return {'kind': 'modification'}
    section = re.fullmatch(r'(국산|외산) [1-4]-[1-3]\.(승용|승합|화물|이륜)\(.+', title)
    require(section, title)
    eco = '친환경' in title
    kind = 'format' if '형식' in title else 'model'
    names = ['제작사', '차명', '형식'] if kind == 'format' else ['제작사', '기종명']
    if eco:
        names.append('연료원')
    elif kind == 'format':
        names.insert(0, '차종')
    require(headers == ['연번', *names, '기준가격'], title)
    return {'kind': kind, 'origin': ORIGIN[section[1]], 'category': CATEGORY[section[2]], 'eco': eco}


def vehicle(fields, section):
    text = {k: str(fields.get(col) or '') for k, col in
            [('make', '제작사'), ('name', '차명'), ('model', '기종명'), ('fuel', '연료원')]}
    # A numeric zero would be a valid format. Never use a truthiness fallback here.
    text['format'] = str(fields['형식']) if fields.get('형식') is not None else ''
    raw = fields.get('차종') or ''
    category = CATEGORY[raw] if raw else section['category']
    return {**section, 'category': category, 'rawCategory': raw, **text,
            **{k + 'Key': key(v) for k, v in text.items()}}


def build(path, out):
    require(hashlib.sha256(path.read_bytes()).hexdigest() == SOURCE['sha256'], 'Unexpected workbook SHA-256')
    sheets, counts, categories = [], Counter(), Counter()
    workbook = load_workbook(path, read_only=True, data_only=False, keep_links=False)
    with ExitStack() as stack:
        stack.callback(workbook.close)
        require(len(workbook.sheetnames) == 43, 'Expected exactly 43 worksheets')
        streams = {}
        for table in COUNTS:
            f = stack.enter_context((out / (table + '.jsonl.gz')).open('wb'))
            streams[table] = stack.enter_context(gzip.GzipFile(filename='', fileobj=f, mode='wb', mtime=0, compresslevel=6))
        for ws in workbook:
            rows = ws.iter_rows(values_only=True)
            header_row = 5 if '친환경' in ws.title else 4
            preamble = [[c for c in next(rows) if c is not None] for _ in range(header_row - 1)]
            require(preamble[-1] == ['(단위 : 천원)'], ws.title)
            header = list(next(rows))
            while header and header[-1] is None:
                header.pop()
            require(header[0] == '연번' and header[-1] == '기준가격'
                    and len(set(header)) == len(header) and all(header), ws.title)
            section = classify(ws.title, header)
            mod = section['kind'] == 'modification'
            table = 'modifications' if mod else 'vehicles'
            count = 0
            for count, values in enumerate(rows, 1):
                row = header_row + count
                require(values[0] == count and all(v is None for v in values[len(header):]), (ws.title, row))
                fields = dict(zip(header, values))
                serial, price = fields.pop('연번'), fields.pop('기준가격')
                entry = {'sheet': ws.title, 'row': row, 'serial': serial, 'priceWon': won(price)}
                if mod:
                    entry.update(kind='modification', fields=fields)
                else:
                    entry.update(vehicle(fields, section))
                    require(entry['makeKey'] and (entry['nameKey'] or entry['modelKey']), (ws.title, row))
                    categories[entry['category']] += 1
                streams[table].write((json.dumps(entry, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8'))
            require(count == ws.max_row - header_row, ws.title)
            counts[table] += count
            sheets.append({'sheet': ws.title, **section, 'preamble': preamble,
                           'headerRow': header_row, 'headers': header, 'rows': count})
    require(counts == COUNTS, dict(counts))
    manifest = {'schema': 1, 'source': SOURCE, 'workbook': '1. 차량/2027 차량.xlsx',
                'sourceUnit': '천원', 'multiplierToWon': 1000, 'counts': counts, 'categories': categories,
                'files': {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(out.glob('*.jsonl.gz'))},
                'sheets': sheets}
    (out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('xlsx', type=Path)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output) as tmp:
        build(args.xlsx, Path(tmp))
        for name in ['vehicles.jsonl.gz', 'modifications.jsonl.gz', 'manifest.json']:
            (Path(tmp) / name).replace(args.output / name)
    print('Validated 43 sheets:', COUNTS)
