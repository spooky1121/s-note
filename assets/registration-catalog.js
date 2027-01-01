// Match the verified S-NOTE classification snapshot. The KR market flag is
// shared by domestic and imported vehicles and is never country-of-origin data.
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SnoteRegistrationCatalog=api;
})(globalThis,function(root){
  'use strict';
  const clean=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/gu,' '):'';
  const key=x=>clean(x).toUpperCase().replace(/\s+/gu,'').replace(/^([A-Z]{1,3})-클래(스?)$/u,'$1클래$2');
  const origin=x=>['domestic','국산'].includes(x)?'국산':['imported','외산','수입'].includes(x)?'외산':'';
  const one=s=>s.size===1?[...s][0]:'';
  // Registration certificates sometimes use a bilingual title or a badge
  // instead of the catalogue's group name. Derive aliases from that same
  // catalogue row. They select a family, never a generation or a trim.
  function certificateTitles(row,make,group,model,titles){
    const family=key(group),english=key(row.model_group_eng_name);
    const badge=clean(row.grade||row.badge_value).toUpperCase();
    if(!family||!english)return;
    if(/[가-힣]/u.test(family)){
      titles.push(family+'('+english+')');
      if(key(model)==='그랜드'+family)titles.push('그랜드'+family+'(GRAND'+english+')');
      if(key(model).includes('하이브리드'))titles.push(family+'하이브리드('+english+'HYBRID)');
      const style=/(?:^| )((?:하이)?리무진)(?=$|[ (])/u.exec(badge);
      if(style)titles.push(family+style[1]);
    }
    // The official Korean spelling of Jeep can be attached directly to
    // both the name and the variant. Accept only a whole listed badge word.
    if(make==='지프'&&key(row.manufacturer_eng_name)==='JEEP'){
      for(const prefix of ['짚','지프']){
        titles.push(prefix+family);
        for(const part of badge.split(' ')){
          if(/^(?:[가-힣]{2,}|\d\.\d)$/u.test(part))titles.push(prefix+family+part);
        }
      }
    }
    // A compact Mercedes badge must actually exist for this class. A
    // class letter by itself or a shared numeric prefix is insufficient.
    if(make==='벤츠'){
      const code=/^(?:AMG )?([A-Z]{1,3}) *(\d{2,3}[A-Z]?)(?: |$)/.exec(badge);
      if(code&&family===code[1]+'클래스'&&english===code[1]+'-CLASS')titles.push(code[1]+code[2]);
    }
    if(make==='BMW'){
      const code=/^(?:GT )?(M?([1-8])\d{2}[A-Z]{1,2})(?: |$)/.exec(badge);
      if(!code)return;
      const title='BMW'+code[1];
      if(family===code[2]+'시리즈'&&english===code[2]+'-SERIES')titles.push(title);
      if(english==='GRANTURISMO')titles.push(title+english,title+'GT');
    }
  }
  function create(rows){
    const names=new Map(),brands=new Map();
    for(const row of rows){
      const make=clean(row.make||row.manufacturer_value);
      if(!make||/^기타/.test(make))continue;
      if(!brands.has(make))brands.set(make,new Set());
      const labels=brands.get(make);
      for(const brand of [make,row.manufacturer_eng_name])if(key(brand))labels.add(key(brand));
      if(make==='지프'&&key(row.manufacturer_eng_name)==='JEEP')labels.add('짚');
      const source=origin(row.origin||row.vehicle_origin);
      const group=row.group||row.model_group_value;
      const model=row.model||row.model_value;
      const titles=[group,model,row.model_group_eng_name,row.model_eng_name];
      certificateTitles(row,make,group,model,titles);
      // Require a complete, delimited class code. "GLA" is a token in
      // GLA-Class, not in Gladiator. Keep collisions in the same maker set.
      const code=/^([A-Z]{3})클래스$/.exec(key(group))?.[1];
      if(code&&key(row.model_group_eng_name)===code+'-CLASS')titles.push(code,code+'클래');
      for(const name of titles){
        const k=key(name);
        if(k.length<2)continue;
        if(!names.has(k))names.set(k,new Map());
        const byMake=names.get(k);
        if(!byMake.has(make))byMake.set(make,{origins:new Set(),groups:new Set()});
        const entry=byMake.get(make);
        if(source)entry.origins.add(source);
        if(group)entry.groups.add(group);
      }
    }
    function match(text){
      const title=clean(text).toUpperCase();
      if(!title||title.length>160)return null;
      const words=title.split(' ');
      // Whole classification labels only. A trim may follow at a word boundary.
      // Do not match an arbitrary substring or silently correct an identifier.
      const starts=[{at:0}];
      for(let start=1;start<Math.min(words.length,5);start++){
        const brand=words.slice(0,start).join('');
        for(const [make,labels] of brands)if(labels.has(brand))starts.push({at:start,make});
      }
      for(let end=words.length;end>0;end--){
        const hits=new Map();
        for(const {at,make} of starts){
          if(at>=end||(!at&&starts.length>1&&end===1))continue;
          const k=key(words.slice(at,end).join(''));
          if(!make&&/^\d+$/.test(k)&&end!==words.length)continue;
          // An unlisted GT variant must not fall back to the ordinary
          // series just because its leading engine badge is shared.
          if(/^BMWM?\d{3}[A-Z]{1,2}$/.test(k)&&/^(?:GT|GRAN *TURISMO)(?: |$)/.test(words.slice(end).join(' ')))continue;
          for(const [m,entry] of names.get(k)||[]){
            if(make&&m!==make)continue;
            if(!hits.has(m))hits.set(m,{origins:new Set(),groups:new Set()});
            const hit=hits.get(m);
            for(const value of entry.origins)hit.origins.add(value);
            for(const group of entry.groups)hit.groups.add(group);
          }
        }
        if(!hits.size)continue;
        if(hits.size!==1)return null;
        const [make,{origins,groups}]=[...hits][0];
        return {make,group:one(groups),origin:one(origins),ambiguousOrigin:origins.size>1,labels:[...brands.get(make)]};
      }
      return null;
    }
    return Object.freeze({match});
  }
  let source,version,index;
  function classify(name){
    const db=root.SnoteVehicleCatalog;
    if(!db)return null;
    if(db!==source||db.version()!==version||!index){
      const rows=db.rows();
      if(!rows.length)return null;
      index=create(rows);source=db;version=db.version();
    }
    return index.match(name);
  }
  // Only a unique catalogue row may supply a trim. No first-row default,
  // manufacture-year inference, or number substitution in a model code.
  function detail(name,manufacturer='',db=root.SnoteVehicleCatalog){
    if(!db||!clean(name))return null;
    const rows=db.rows(),brand=db===root.SnoteVehicleCatalog?classify(name):create(rows).match(name);
    if(!brand?.group||manufacturer&&!brand.labels.includes(key(manufacturer)))return null;
    const group=rows.filter(r=>r.make===brand.make&&r.group===brand.group);
    if(!group.length)return null;
    const norm=value=>{
      let s=key(value).replace(/[·()（）]/g,'');
      if(brand.make==='BMW')s=s.replace(/M-?(?:스포츠(?:패키지)?|SPORT(?:PACKAGE)?|SP)$/,'MSPORT');
      if(brand.make==='테슬라')s=s.replace(/MODEL([3YSX])/g,'모델$1').replace(/LONGRANGE/g,'롱레인지').replace(/PERFORMANCE/g,'퍼포먼스').replace(/^(롱레인지|퍼포먼스)AWD$/,'$1');
      return s;
    };
    const titles=new Set([norm(name)]);
    for(const label of brand.labels)if(norm(name).startsWith(label))titles.add(norm(name).slice(label.length));
    const exact=[],models=new Set();
    for(const row of group){
      const g=norm(row.model);
      // The original generation often has exactly the family name. Seeing
      // the latter alone doesn't establish that the car is the oldest one.
      if(g!==norm(row.group))for(const title of titles)if(title===g||title.startsWith(g)&&title.slice(g.length)===norm(row.grade+ (row.subgrade||'')))models.add(row.model);
      if(!row.grade)continue;
      const grade=norm(row.grade+(row.subgrade||''));
      const labels=[row.model,row.group,row.model_group_eng_name].filter(Boolean).map(norm);
      if(labels.some(label=>titles.has(label+grade)))exact.push(row);
    }
    const hits=exact.length?exact:group.filter(r=>models.has(r.model));
    const generation=one(new Set((hits.length?hits:group).map(r=>r.model)));
    const trim=exact.length===1?exact[0]:null;
    return {make:brand.make,group:brand.group,generation,grade:trim?.grade||'',subgrade:trim?.subgrade||'',id:trim?.id||''};
  }
  function category(type){
    const k=/^(?:경형|소형|중형|대형)?(승용|승합|화물|이륜)(?:자동차|차)?$/.exec(key(type));
    return k&&({승용:'passenger',승합:'van',화물:'truck',이륜:'motorcycle'})[k[1]];
  }
  // Only a complete set of exact format-and-name records may supply a missing
  // origin. A manufacturer name in another language must be in the same DB row.
  function exactRows(result,input,brand){
    if(!input.format||!input.name||!brand||!result?.total||result.candidates.length!==result.total)return [];
    return result.candidates.filter(r=>r.kind==='format'&&r.category===input.category&&
      clean(r.format)===clean(input.format)&&clean(r.name).toUpperCase()===clean(input.name).toUpperCase()&&
      brand.labels.includes(key(r.make))&&(!input.origin||r.origin===input.origin)&&
      (!r.eco||!input.fuel||key(r.fuel)===key(input.fuel)));
  }
  // The notice often omits the repeated maker or a bilingual caption.
  // This can establish origin only, never a price or an official row ID.
  // Require a complete response for the exact format, unanimous origin
  // and a matching full title, not simply a shared brand or model prefix.
  function noticeOrigin(result,input,brand,index){
    const rows=result?.candidates;
    if(!brand.group||result?.strict||result?.formatMissing||!rows?.length||rows.length!==result.total||
       !rows.every(r=>r.kind==='format'&&r.category===input.category&&clean(r.format)===clean(input.format)))return '';
    const country=one(new Set(rows.map(r=>origin(r.origin))));
    if(!country)return '';
    const title=clean(input.name),names=new Set([key(title)]);
    const [prefix,...rest]=title.split(' ');
    if(rest.length&&brand.labels.includes(key(prefix)))names.add(key(rest.join(' ')));
    const bilingual=/^([가-힣 ]+)\s*\([A-Z ]+\)$/iu.exec(title);
    if(bilingual){
      // A single compact token cannot fall back to a matching first word.
      const exact=index?index.match(key(title)):classify(key(title));
      if(exact?.make===brand.make&&exact.group===brand.group)names.add(key(bilingual[1]));
    }
    const fuel=key(input.fuel);
    const matches=rows.some(r=>brand.labels.includes(key(r.make))&&names.has(key(r.name))&&
      (r.eco ? !!fuel&&(key(r.fuel)===fuel||key(r.fuel)==='하이브리드'&&/^하이브리드\((?:휘발유|경유|LPG|엘피지)\+전기\)$/u.test(fuel))
        : !fuel||/^(?:휘발유(?:\(무연\))?|가솔린|경유|디젤|LPG|엘피지)$/u.test(fuel)));
    return matches?country:'';
  }
  async function enrich(fields,options={}){
    const data={...fields},derived={};
    if(!data.model||data.conflicts?.length)return {data,derived};
    if(!options.index){
      try{
        if(!root.SnoteVehicleCatalog)await root.SnoteFeatures?.load('catalog');
        await root.SnoteVehicleCatalog?.ready;
      }catch{return {data,derived};}
    }
    const brand=options.index?options.index.match(data.model):classify(data.model);
    if(!brand||data.manufacturer&&!brand.labels.includes(key(data.manufacturer)))return {data,derived};
    if(!data.manufacturer){data.manufacturer=brand.make;derived.manufacturer='차량분류표';}
    if(!data.origin&&brand.origin){data.origin=brand.origin;derived.origin='차량분류표';}
    const input={category:category(data.vehicleType),year:2027,origin:'',make:data.manufacturer,
      name:data.model,format:data.registrationFormat,fuel:data.fuelType||''};
    const wide=options.wideFormatLetter===true&&/^20\d{2}$/.test(data.modelYear)&&
      /^[A-Z][A-Z0-9]{2,11}-[A-Z]-0$/.test(input.format);
    if((!data.origin||wide)&&!brand.ambiguousOrigin&&input.category&&input.format){
      try{
        const search=options.search||(query=>root.SnoteVehiclePriceLookup.verifiedSearch(
          query,root.snoteVehicleTaxonomyBridge,root.SnoteVehicleStandardValue.rules,
          {use:['자가용','비사업용','비영업용'].includes(data.usage)?'private':['사업용','영업용'].includes(data.usage)?'business':''}));
        const result=await search(input);
        // verifiedSearch returns a name-prefix page after a missing format.
        // Only formatMissing from the original, unaliased query establishes
        // absence. Neither an empty list nor a suggested row is evidence.
        const direct=(r,q)=>!r.strict&&r.year===q.year&&r.rawFormat===q.format&&r.searchFormat===q.format&&
          !r.match&&Array.isArray(r.candidates)&&Number.isSafeInteger(r.total)&&r.total>=r.candidates.length;
        if(wide&&direct(result,input)&&result.formatMissing===true&&
           !result.candidates.some(r=>key(r.format)===input.format||r.formatKey===input.format)){
          const letter={...input,format:input.format.slice(0,-1)+'O'};
          const official=await search(letter);
          if(direct(official,letter)&&official.formatMissing===false&&official.total===1){
            const [row]=exactRows(official,letter,brand);
            const country=origin(row?.origin);
            if(country&&(!data.origin||origin(data.origin)===country)){
              data.registrationFormat=letter.format;
              derived.registrationFormat='글자 폭 및 2027 고시 형식표';
              if(!data.origin){data.origin=country;derived.origin='2027 고시 형식표';}
            }
          }
        }else if(!data.origin){
          const rows=result.strict?(result.match?[result.match]:[]):exactRows(result,input,brand);
          const found=one(new Set(rows.map(r=>origin(r.origin))))||noticeOrigin(result,input,brand,options.index);
          if(found){data.origin=found;derived.origin='2027 고시 형식표';}
        }
      }catch{/* Missing reference data cannot invalidate a recognized field. */}
    }
    return {data,derived};
  }
  function excludedTruck(row){
    return [row?.name,row?.model,row?.group].some(name=>
      /^(?:(?:현대|기아)(?:자동차)?\s*)?(?:포터\s*(?:2|II)|봉고\s*(?:3|III))(?![A-Z0-9])/i.test(clean(name))
      &&!/미니버스|승합/.test(clean(name)));
  }
  return Object.freeze({create,classify,detail,enrich,exactRows,excludedTruck});
});
