// Match only complete registration evidence. This module never opens a connection
// or loads the 2027 price tables. The caller supplies an authenticated DB reader.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SnoteVehiclePriceLookup = factory();
})(globalThis, function () {
  'use strict';
  const source = Object.freeze({
    year: 2027, notice: '행정안전부고시 제2026-87호',
    effectiveFrom: '2027-01-01', effectiveTo: '2027-12-31',
    sha256: '84b90a8484cb69bf7a7505a91884432e545c4133ff2e421583c5e33a543413e3',
    url: 'https://www.mois.go.kr/frt/bbs/type001/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000016&nttId=132204'
  });
  const categories = new Map([
    ['passenger','passenger'], ['van','van'], ['truck','truck'], ['motorcycle','motorcycle'], ['special','special'],
    ['lightPassenger','passenger'], ['lightTruck','truck'], ['lightVan','van']
  ]);
  const rawTypes = new Map([['승용','passenger'], ['승합','van'], ['화물','truck'], ['이륜','motorcycle'], ['특수','special']]);
  const aliases = new Map([
    ['테슬라','TESLA'], ['벤츠','MERCEDES-BENZ'], ['메르세데스벤츠','MERCEDES-BENZ'], ['아우디','AUDI'],
    ['비엠더블유','BMW'], ['폭스바겐','VOLKSWAGEN'], ['포르쉐','PORSCHE'], ['현대자동차','현대'], ['기아자동차','기아']
  ]);
  const columns = ['make', 'format', 'name', 'model', 'fuel'];
  const key = text => text.normalize('NFKC').toUpperCase().replace(/\s+/gu, '');
  const exact = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const hint = text => text.replace(/[O0]/g, '0').replace(/[I1]/g, '1');
  const empty = () => ({candidates:[], match:null, total:0});
  const hasPrefix = query => [query.nameKey, query.modelKey].some(value => [...value].length >= 2);

  function request(input) {
    const category = categories.get(input?.category), origin = input?.origin ?? '';
    if (input?.year !== source.year || !category || !['domestic','imported',''].includes(origin)) return null;
    const query = {year:source.year, category, origin};
    for (const column of columns) {
      let value = input[column] ?? '';
      if (column === 'format' && Number.isSafeInteger(value) && value >= 0) value = String(value);
      if (typeof value !== 'string' || value.length > 160) return null;
      query[column + 'Key'] = key(value);
    }
    if (!query.formatKey && !hasPrefix(query)) return null;
    query.makeKey = aliases.get(query.makeKey) || query.makeKey;
    return query;
  }

  function valid(row, query) {
    if (!row || row.category !== query.category || !['domestic','imported'].includes(row.origin)
        || (query.origin && row.origin !== query.origin) || !Number.isSafeInteger(row.priceWon)
        || row.priceWon <= 0 || row.priceWon % 1000 !== 0 || typeof row.sheet !== 'string'
        || typeof row.eco !== 'boolean' || !['format','model'].includes(row.kind)
        || !Number.isSafeInteger(row.row) || !Number.isSafeInteger(row.serial) || row.serial < 1
        || row.row !== row.serial + (row.eco ? 5 : 4)) return false;
    const sheet = /^(국산|외산) [1-4]-[1-3]\.(승용|승합|화물|이륜)\(/u.exec(row.sheet);
    if (!sheet || (sheet[1] === '국산' ? 'domestic' : 'imported') !== row.origin
        || row.eco !== row.sheet.includes('친환경') || (row.kind === 'format') !== row.sheet.includes('형식')
        || rawTypes.get(row.rawCategory || sheet[2]) !== row.category) return false;
    return columns.every(k => typeof row[k] === 'string' && key(row[k]) === row[k + 'Key'])
      && !!row.makeKey && !!row.fuelKey === row.eco
      && (row.kind === 'format' ? !!row.nameKey && !row.modelKey : !!row.modelKey && !row.nameKey && !row.formatKey);
  }

  function score(row, query) {
    const label = row.nameKey || row.modelKey;
    const names = [query.nameKey, query.modelKey].filter(Boolean);
    return (query.makeKey && row.makeKey === query.makeKey ? 32 : 0)
      + (query.formatKey && row.formatKey === query.formatKey ? 16 : 0)
      + (names.includes(label) ? 8 : names.some(n => label.startsWith(n)) ? 4 : 0)
      + (query.fuelKey && row.fuelKey === query.fuelKey ? 2 : 0)
      + (query.formatKey && hint(row.formatKey) === hint(query.formatKey) ? 1 : 0);
  }

  function resolve(input, query, rows) {
    if (!query.origin || !query.makeKey || !query.formatKey || !query.nameKey
        || (query.modelKey && query.modelKey !== query.nameKey)) return null;
    // Detect collisions before comparing raw spelling. Missing fuel on a
    // general sheet is no evidence for choosing between overlapping tables.
    const possible = rows.filter(row => row.kind === 'format'
      && row.makeKey === key(input.make) && row.nameKey === query.nameKey && row.formatKey === query.formatKey);
    if (possible.length !== 1) return null;
    const row = possible[0];
    if (exact(input.make).toUpperCase() !== exact(row.make).toUpperCase()
        || exact(String(input.format)) !== exact(row.format)
        || exact(input.name).toUpperCase() !== exact(row.name).toUpperCase()) return null;
    if (row.eco) {
      if (row.fuelKey !== query.fuelKey) return null;
    } else {
      if (!row.rawCategory || (query.fuelKey && !['휘발유','가솔린','경유','디젤','LPG','엘피지'].includes(query.fuelKey))) return null;
    }
    return row;
  }

  async function search(input, fetchRows) {
    const query = request(input);
    if (!query) return empty();
    const evidence = {make:input.make, format:input.format, name:input.name};
    const read = async args => {
      const data = await fetchRows({...args});
      if (data && 'source' in data && (data.source?.year !== source.year || data.source?.sha256 !== source.sha256))
        throw new Error('2027년 기준가격 자료의 출처를 확인해 주세요.');
      if (!Array.isArray(data?.candidates) || !Number.isSafeInteger(data.total)
          || data.total < data.candidates.length || data.candidates.length > 50)
        throw new Error('기준가격 조회 결과를 확인할 수 없습니다.');
      return data;
    };
    let data = await read(query);
    const primary = data.total > 0;
    // One secondary search can suggest a misspelled format. Never auto-select a hint.
    if (!primary && query.formatKey && hasPrefix(query)) {
      data = await read({...query, formatKey:''});
    }
    const candidates = data.candidates.filter(row => valid(row, query))
      .sort((a,b) => score(b, query) - score(a, query));
    const complete = primary && candidates.length === data.total;
    return {candidates, match:complete ? resolve(evidence, query, candidates) : null, total:data.total};
  }
  // Both the purchase form and read-only audits must verify the workbook
  // and the same residual table before displaying any reference value.
  async function verifiedSearch(input, bridge, rules) {
    const ctx=bridge?.context();
    if(!ctx?.canWrite)throw Error('매입 권한을 확인해 주세요.');
    const result=await search(input,async query=>{
      const data=await bridge.prices(ctx,query);
      if(data?.source?.sha256!==source.sha256 || data.rules?.id!==rules.id
          ||data.rules.sha256!==rules.sha256 ||data.rules.provisionalUnitWon!==rules.provisionalUnitWon)
        throw Error('고시와 잔가율의 자료 버전을 확인해 주세요.');
      return data;
    });
    if(result.match||!input.origin)return result;
    const catalog=globalThis.SnoteRegistrationCatalog;
    const brand=catalog?.classify(input.name);
    if(!brand||brand.make!==input.make)return result;
    const rows=catalog.exactRows(result,input,brand);
    if(rows.length!==1)return result;
    const official={...input,make:rows[0].make};
    const match=resolve(official,request(official),result.candidates);
    return {...result,match};
  }
  return Object.freeze({source, search, verifiedSearch});
});
