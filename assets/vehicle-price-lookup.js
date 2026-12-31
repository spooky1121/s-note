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
    return {candidates, formatMissing:!!query.formatKey&&!primary, match:complete ? resolve(evidence, query, candidates) : null, total:data.total};
  }
  // Both the purchase form and read-only audits must verify the workbook
  // and the same residual table before displaying any reference value.
  async function verifiedRows(input, bridge, rules) {
    const ctx=bridge?.context();
    if(!ctx?.canWrite)throw Error('매입 권한을 확인해 주세요.');
    const result=await search(input,async query=>{
      const data=await bridge.prices(ctx,query);
      if(data?.source?.sha256!==source.sha256 || data.rules?.id!==rules.id
          ||data.rules.sha256!==rules.sha256 ||data.rules.standardUnitWon!==rules.standardUnitWon)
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
  // These rules apply to an individual approved workbook, never to stored OCR.
  const formatAliases=Object.freeze({2027:Object.freeze({TESLA:Object.freeze({'003':'3'})})});
  function teslaTitle(value){
    return key(value||'').replace(/^(?:TESLA|테슬라)/,'').replace(/^모델/,'MODEL')
      .replace('프리미엄','PREMIUM').replace('스탠다드','STANDARD').replace('레인지','RANGE')
      .replace('롱','LONG').replace('퍼포먼스','PERFORMANCE').replace('플러스','PLUS');
  }
  function teslaSpec(input,detail){
    const title=teslaTitle(input.name);
    const parts=/^(MODEL[3Y])(.*)$/.exec(title);
    if(!parts||!['TESLA','테슬라'].includes(key(input.make||'')))return null;
    const format=String(input.format||'').trim();
    const mapped=formatAliases[input.year]?.TESLA[format]||format;
    const edition=value=>value.replace(/^(LONGRANGE|PERFORMANCE)AWD$/,'$1');
    const written=edition(parts[2]);
    const grade=edition(teslaTitle(detail.grade)+teslaTitle(detail.subgrade));
    const trim=written||grade;
    const generation=teslaTitle(detail.generation);
    const valid=!!trim&&(!grade||grade===trim)&&(!generation||generation===parts[1]||generation===parts[1]+trim)
      &&(!input.model||teslaTitle(input.model)===parts[1]+trim)
      &&input.category==='passenger'&&(!input.origin||input.origin==='imported')&&key(input.fuel||'')==='전기'
      &&['private','business'].includes(detail.use);
    return {mapped,format,title:parts[1]+trim,valid};
  }
  async function verifiedSearch(input,bridge,rules,detail={}){
    const spec=teslaSpec(input,detail);
    const query=spec?{...input,format:spec.mapped}:input;
    const result=await verifiedRows(query,bridge,rules);
    const rawFormat=String(input.format||'');
    const audit={rawFormat,searchFormat:spec?.mapped||rawFormat,year:input.year};
    if(!spec)return {...result,...audit};
    const matches=result.candidates.filter(row=>row.kind==='format'&&row.makeKey==='TESLA'&&row.format===spec.mapped&&
      row.category==='passenger'&&row.origin==='imported'&&row.eco&&row.fuelKey==='전기'&&row.nameKey===spec.title);
    const match=spec.valid&&spec.mapped==='3'&&result.total===result.candidates.length&&matches.length===1?matches[0]:null;
    return {...result,...audit,match,strict:true,method:!match?'review':spec.format!==spec.mapped?'tesla-003-2027':'exact'};
  }
  async function purchaseLookup(input,bridge,rules,detail){
    const result=await verifiedSearch(input,bridge,rules,detail);
    const {rawFormat,searchFormat,method}=result;
    const decision={...purchaseDecision(input,result,detail),rawFormat,searchFormat,method};
    if(decision.row||!input.format||!input.make||!input.category||!result.formatMissing)
      return {result,decision};
    // Missing format. Only an explicitly confirmed model entry may replace it.
    // Prefix hits may be reviewed but never automatically priced by similarity.
    const isRayEV=key(searchFormat)==='TAM52CW-B-4-G7A'&&['기아','KIA'].includes(key(input.make));
    const model=input.model||(isRayEV?'레이EV':input.name);
    if(!model||key(model).length<2)return {result,decision};
    const byModel=await verifiedRows({...input,format:'',name:'',model},bridge,rules);
    const brand=globalThis.SnoteRegistrationCatalog?.classify(input.name);
    const maker=key(input.make),names=new Set([maker,aliases.get(maker)]);
    if(brand?.labels.includes(maker))for(const m of brand.labels)names.add(m);
    const rows=byModel.candidates.filter(r=>r.kind==='model'&&names.has(r.makeKey)&&r.modelKey===key(model));
    // W is absent from the 2027 notice. Show reference rows apart from the
    // selector, so none can be applied to W by choosing a similar identifier.
    const ray=input.year===2027&&isRayEV;
    if(ray){
      const list=await verifiedRows({year:2027,origin:'domestic',category:'passenger',make:'기아',name:'레이EV',fuel:'전기',format:''},bridge,rules);
      decision.comparisons=['V','U','S'].flatMap(letter=>list.candidates.filter(r=>r.make==='기아'&&r.nameKey==='레이EV'&&r.fuel==='전기'
        &&r.format==='TAM52C'+letter+'-B-4-G7A'));
    }
    const complete=byModel.total===byModel.candidates.length;
    if(!ray&&!result.strict&&complete&&rows.length===1&&input.origin&&input.model&&
      (!rows[0].eco||rows[0].fuelKey===key(input.fuel||''))&&['private','business'].includes(detail.use)){
      return {result:{...byModel,candidates:rows,total:1},decision:{...decision,row:rows[0],method:'model'}};
    }
    return {result:{...byModel,candidates:rows,total:complete?rows.length:byModel.total},
      decision:{...decision,method:'model',fallback:true,canUseInitial:complete&&!rows.length}};
  }
  // Compare the complete model and trim. Sport, M Sport Pro and special
  // editions remain distinct. The registration and workbook strings stay raw.
  function bmwSportLabel(value) {
    const compact=key(value).replace(/^BMW/,'');
    const suffix=/M-?(?:스포츠(?:패키지)?|SPORT(?:PACKAGE)?|SP)$/u;
    return suffix.test(compact)?compact.replace(suffix,'MSPORT'):null;
  }
  function bmwSportRows(rows,name,grade,trim){
    const title=name.replace(/^BMW/,'');
    const spec=grade+trim;
    const full=bmwSportLabel(title),option=bmwSportLabel(spec);
    if(!full&&!option)return null;
    if(full&&spec&&!option)return [];
    const keys=new Set();
    if(full){
      if(!spec||option==='MSPORT'||full===option||full.endsWith(option))keys.add(full);
    }else if(option){
      // For example, Z4 + sDrive20i MSP or 3시리즈 + 320i M 스포츠.
      keys.add(title+option);
      if(/^[1-8](?:시리즈|SERIES)$/.test(title)&&option.startsWith(title[0]))keys.add(option);
      if(option.startsWith(title))keys.add(option);
      if(option!=='MSPORT'&&title.endsWith(option.slice(0,-'MSPORT'.length)))keys.add(title+'MSPORT');
    }
    return rows.filter(row=>keys.has(bmwSportLabel(row.name)));
  }
  // Use only complete, verified format results. A probable selection never
  // changes the underlying OCR data or the exact-match contract of search().
  function purchaseDecision(input,result,detail={}) {
    const {candidates,match,total}=result;
    const original={row:match||null};
    if(result.strict)return match&&!input.origin?{...original,inferredOrigin:match.origin}:original;
    if(!input.name||!input.make||!input.format||!request(input)||
       total!==candidates.length||input.model&&key(input.model)!==key(input.name))return original;
    // Only infer an origin for a probable row when the complete lookup
    // returned one origin across all candidates. Never infer it from a brand.
    if(!input.origin){
      const origins=new Set(candidates.map(r=>r.origin));
      if(origins.size!==1)return original;
      const origin=candidates[0].origin;
      if(!['domestic','imported'].includes(origin))return original;
      const inferred=purchaseDecision({...input,origin},result,detail);
      return inferred.reason?{...inferred,inferredOrigin:origin}:original;
    }
    const norm=v=>key(String(v||''));
    const make=norm(input.make),name=norm(input.name),format=norm(input.format);
    const generation=norm(detail.generation),grade=norm(detail.grade),trim=norm(detail.subgrade);
    const modelYear=String(detail.modelYear||'');
    const same=candidates.filter(r=>r.kind==='format'&&r.category===categories.get(input.category)&&
      r.origin===input.origin&&r.formatKey===format);
    const desired=aliases.get(make)||make;
    const mini=['미니','MINI','BMW'].includes(make)&&input.origin==='imported'&&
      ['클럽맨','쿠퍼클럽맨','미니쿠퍼클럽맨','CLUBMAN','COOPERCLUBMAN','MINICOOPERCLUBMAN'].includes(name);
    // Only interpret the year-list notation for MINI Cooper Clubman.
    // Never derive model year from manufacture date or first registration.
    if(mini){
      if(!/^20\d{2}$/.test(modelYear)||Number(modelYear)>input.year||
         (generation&&!['쿠퍼클럽맨','MINICOOPERCLUBMAN','COOPERCLUBMAN'].includes(generation)))return original;
      const options=same.filter(row=>{
        if(row.makeKey!=='BMW')return false;
        const suffix=/^MINI\s+Cooper\s+Clubman\s*\((\d{2}(?:\s+\d{2})*)\)$/i.exec(row.name.trim());
        return suffix&&suffix[1].split(/\s+/).includes(modelYear.slice(-2));
      });
      return decide(options,'클럽맨 모델연도 '+modelYear+'년');
    }
    const brand=globalThis.SnoteRegistrationCatalog?.classify(input.name);
    const makes=new Set([make,desired]);
    if(brand?.labels.includes(make))for(const label of brand.labels)makes.add(label);
    const family=same.filter(r=>makes.has(r.makeKey));
    function decide(options,reason){
      if(options.length!==1)return {row:null};
      const row=options[0];
      if(row.eco ? !row.fuelKey||row.fuelKey!==norm(input.fuel) :
         !row.rawCategory||input.fuel&&!['휘발유','가솔린','경유','디젤','LPG','엘피지'].includes(norm(input.fuel)))return {row:null};
      return row===match?original:{row,reason};
    }
    if(make==='BMW'){
      const options=bmwSportRows(family,name,grade,trim);
      if(options)return decide(options,'BMW M 스포츠 등급 표기 대조');
    }
    // Do not let a generic name override a more specific selected trim.
    let label='';
    if(['포르쉐','PORSCHE'].includes(make)&&['카이엔','CAYENNE'].includes(name)&&grade){
      if(grade!=='3.0'||trim||generation&&!/^(카이엔|CAYENNE)(\(PO536\))?$/.test(generation))return {row:null};
      label='CAYENNE';
    }else if(make==='현대'&&name==='스타렉스'&&generation==='그랜드스타렉스')label='그랜드스타렉스';
    else if(make==='현대'&&name==='제네시스'&&generation==='제네시스쿠페')label='제네시스쿠페';
    else if(make==='기아'&&name==='K5'&&generation==='K5하이브리드')label='K5하이브리드';
    else if(make==='기아'&&name==='레이'&&generation.endsWith('레이EV')&&norm(input.fuel)==='전기')label='레이EV';
    else if(make==='기아'&&name==='카니발'&&grade.includes('하이리무진'))label='카니발하이리무진';
    else if(desired==='MERCEDES-BENZ'&&['GLC-클래스','GLC클래스','GLC-CLASS'].includes(name)&&grade==='GLC300E4MATIC')label='GLC300E4MATIC';
    if(label)return decide(family.filter(r=>r.nameKey===label),'분류표 차명·등급 대조');
    if(match)return original;
    return decide(family.filter(r=>r.nameKey===name),'제조사·차명·형식 표기 대조');
  }
  return Object.freeze({source, search, verifiedSearch, purchaseDecision, purchaseLookup});
});
