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
    // Only use body names that distinguish a specific line in this make.
    if(make==='지프'){
      for(const [ko,en] of [['사하라','SAHARA'],['루비콘','RUBICON']]){
        if(badge.split(' ').includes(ko))titles.push(ko,en);
      }
    }
    if(/[가-힣]/u.test(family)){
      titles.push(family+'('+english+')');
      if(key(model)===family+'쿠페')titles.push(family+'쿠페('+english+'COUPE)',english+'COUPE');
      if(key(model)==='그랜드'+family)titles.push('그랜드'+family+'(GRAND'+english+')');
      if(key(model).includes('하이브리드'))titles.push(family+'하이브리드('+english+'HYBRID)');
      if(/(?:휘발유|가솔린|디젤)\+전기/.test(row.badge_group_value||'')){
        titles.push(family+'하이브리드',english+'HYBRID');
      }
      const style=/(?:^| )((?:하이)?리무진)(?=$|[ (])/u.exec(badge);
      if(style)titles.push(family+style[1]);
      for(const alias of familyAliases[group]||[]){
        if(/^[A-Z]/.test(alias))titles.push(family+'('+alias+')');
      }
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
    if(make==='볼보'&&/^(?:XC|S|V)\d{2}$/.test(family)){
      const motor=/^([BDT]\d)(?: |$)/.exec(badge)?.[1];
      if(motor){
        titles.push(family+motor);
        if(/4WD/.test(row.badge_group_value||''))titles.push(family+motor+'AWD');
      }
    }
    // A compact Mercedes badge must actually exist for this class.
    if(make==='벤츠'){
      const code=/^(?:AMG )?([A-Z]{1,3}) *(\d{2,3}[A-Z]?)(?: |$)/.exec(badge);
      if(code&&family===code[1]+'클래스'&&english===code[1]+'-CLASS'){
        titles.push(code[1]+code[2]);
        if(/(?:^| )AMG(?: |$)/.test(badge))titles.push('AMG'+code[1]+code[2]);
      }
    }
    if(make==='BMW'){
      if(/^\d시리즈$/.test(family)&&key(badge).startsWith('액티브하이브리드'))titles.push('ACTIVEHYBRID'+family[0]);
      const code=/^(?:GT )?(M?([1-8])\d{2}[A-Z]{1,2})(?: |$)/.exec(badge);
      if(!code)return;
      const title='BMW'+code[1];
      if(family===code[2]+'시리즈'&&english===code[2]+'-SERIES')titles.push(title,code[1]);
      if(english==='GRANTURISMO'){
        titles.push(title+english,title+'GT');
        if(badge.includes('XDRIVE'))titles.push(title+'XDRIVE'+english,title+'XDRIVEGT');
      }
    }
  }
  // Resolve only catalogue-backed names. These are spellings, not mappings
  // to particular record IDs. Preserve numbers, decimal points and '+'.
  const makerAliases={
    '벤츠':['MERCEDES BENZ','MERCEDES','BENZ','메르세데스 벤츠','메르세데스'],
    '미니':['MINL'],'BMW':['비엠더블유','비엠더블류'],'폭스바겐':['VW','폴크스바겐'],
    '도요타':['토요타'],'지프':['짚'],'KG모빌리티(쌍용)':['KGM','KG MOBILITY','SSANGYONG','쌍용','KG모빌리티'],
    '르노코리아(삼성)':['RENAULT SAMSUNG','르노삼성','르노코리아','RENAULT KOREA','RENAULT'],
    '쉐보레(GM대우)':['CHEVROLET','쉐보레','GM대우','대우'],'시트로엥/DS':['CITROEN','시트로엥']
  };
  const familyAliases={'카니발':['CARNIVAL'],'쏘렌토':['소렌토','쓰렌토','스렌토'],'싼타페':['산타페'],
    '팰리세이드':['펠리세이드','팔리세이드'],'쏘나타':['소나타'],'아반떼':['AVANTE']};
  const dash=x=>clean(x).replace(/[‐‑‒–—−]/gu,'-').toUpperCase();
  const compact=x=>key(dash(x)).replace(/[-_·]/g,'');
  const sameMaker=(brand,make)=>brand.labels.some(x=>compact(x)===compact(make));
  // The snapshot mixes Korean and English even within a single badge.
  // Translate both sides of the comparison, never the original OCR field.
  function variant(x){
    return compact(x).replace(/[()]/g,'').replace(/GRANTURISMO/g,'GT')
      .replace(/QUATTRO/g,'콰트로')
      .replace(/HYBRID/g,'하이브리드').replace(/LONGRANGE/g,'롱레인지')
      .replace(/PERFORMANCE/g,'퍼포먼스').replace(/PREMIUM/g,'프리미엄')
      .replace(/RUBICON/g,'루비콘').replace(/SAHARA/g,'사하라')
      .replace(/COUPE/g,'쿠페').replace(/SPORTBACK/g,'스포트백')
      .replace(/M(?:스포츠(?:패키지)?|SPORT(?:PACKAGE)?|SP$)/g,'MSPORT')
      .replace(/CALL?IGRAPHY/g,'캘리그래피').replace(/SIGNATURE/g,'시그니처')
      .replace(/LUXURY/g,'럭셔리').replace(/PRESTIGE/g,'프레스티지');
  }
  function parts(row){
    const family=variant(row.group||row.model_group_value),model=variant(row.model||row.model_value);
    const groups=[family,variant(row.model_group_eng_name),...(familyAliases[row.group||row.model_group_value]||[]).map(variant)].filter(Boolean);
    const models=[model,variant(row.model_eng_name)].filter(Boolean);
    if(family&&model.includes(family))for(const label of groups)models.push(model.replace(family,label));
    const grades=[row.grade||row.badge_value,row.badge_eng_name].filter(Boolean).map(variant);
    const trims=[row.subgrade||row.badge_detail_value,row.badge_detail_eng_name].filter(Boolean).map(variant);
    const fuels=[row.badge_group_value,row.badge_group_eng_name].filter(Boolean).map(variant);
    return {groups,models,grades,trims,fuels};
  }
  // Recognize a run-together model and a *whole* grade or trim. A short
  // engine badge or a generic edition name is not a model identifier.
  function variantMatch(p,title,make){
    const {groups,models,grades,trims,fuels}=p;
    const code=models[0]?.match(/(?:^|[^A-Z])([A-Z]{1,2}\d{1,3})$/)?.[1];
    const generation=code&&!groups.includes(code)&&['BMW','벤츠','아우디'].includes(make)?[code]:[];
    const leads=[...models,...groups,...generation].filter(x=>x.length>=2&&title.startsWith(x));
    const complete=grades.flatMap(g=>trims.length?trims.map(t=>g+t):[g]);
    for(const head of leads){
      const tail=title.slice(head.length);
      if(!tail)continue;
      if(complete.includes(tail)||fuels.some(f=>complete.includes(tail.slice(f.length))&&tail.startsWith(f)))return 'full';
      if(trims.includes(tail)||grades.includes(tail))return 'family';
      // An attached displacement must be a complete catalogue token.
      if(/^\d\.\dD?$/.test(tail)){
        const engine=tail.slice(0,3);
        if(tail.endsWith('D')&&!fuels.some(f=>f.includes('디젤')))continue;
        if(grades.some(g=>g.startsWith(engine)&&!/^\d/.test(g.slice(engine.length))))return 'family';
      }
    }
    return '';
  }
  // Require a complete independent family label before forgiving one
  // misread Korean syllable in a parallel caption. Model codes are literal.
  function parallelLabel(body,row){
    const pair=/^([가-힣]{2,15})\(([A-Z가-힣]{3,24})\)$/.exec(key(body));
    if(!pair)return false;
    const group=key(row.group||row.model_group_value),eng=key(row.model_group_eng_name);
    if(!eng||!group)return false;
    const [,ko,en]=pair;
    if(eng===en&&group.length===ko.length&&/^[가-힣]+$/.test(group))
      return [...ko].filter((c,i)=>group[i]!==c).length===1;
    if(ko===group+'하이브리드'&&key(row.model||row.model_value).includes('하이브리드'))
      return en===eng+'HYBRI';
    return eng.includes('LI')&&(ko===group||familyAliases[group]?.includes(ko))&&
      [eng.replace('LI','니'),eng.replace('LI','U')].includes(en);
  }
  // The provider identifies a family with two codes. Group codes alone
  // repeat across makes, and leading zeroes are part of the identity.
  function familyCode(row){
    return row.manufacturer_code&&row.model_group_code?row.manufacturer_code+'/'+row.model_group_code:'';
  }
  function create(rows){
    const names=new Map(),brands=new Map(),prefixes=new Map(),byMaker=new Map(),codes=new Map();
    for(const row of rows){
      const make=clean(row.make||row.manufacturer_value);
      if(!make||/^기타/.test(make))continue;
      if(!brands.has(make)){
        brands.set(make,new Set((makerAliases[make]||[]).map(key)));
        byMaker.set(make,[]);codes.set(make,new Map());
      }
      byMaker.get(make).push(row);
      const labels=brands.get(make);
      for(const brand of [make,row.manufacturer_eng_name])if(key(brand))labels.add(key(brand));
      if(make==='지프'&&key(row.manufacturer_eng_name)==='JEEP')labels.add('짚');
      const source=origin(row.origin||row.vehicle_origin);
      const group=row.group||row.model_group_value;
      const perMake=codes.get(make);
      if(!perMake.has(group))perMake.set(group,new Set());
      perMake.get(group).add(familyCode(row));
      const model=row.model||row.model_value;
      const titles=[group,model,row.model_group_eng_name,row.model_eng_name,...(familyAliases[group]||[])];
      if(/-(CLASS|SERIES)$/.test(key(row.model_group_eng_name)))titles.push(compact(row.model_group_eng_name));
      if(make==='미니'&&['클럽맨','컨트리맨','페이스맨','로드스터'].includes(group)){
        for(const prefix of ['COOPER','COOPER S','COOPER D','COOPER SD'])titles.push(prefix+key(row.model_group_eng_name));
      }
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
    for(const [make,labels] of brands)for(const label of labels){
      const k=compact(label);
      if(!prefixes.has(k))prefixes.set(k,new Set());
      prefixes.get(k).add(make);
    }
    // Build this smaller, second index lazily. A typical family name
    // resolves in the first map without inspecting any equipment levels.
    const badges=new Map();
    function lookupVariants(title,makers,explicit){
      const query=variant(title);
      if(!query||query.length<3||/^\d+(?:\.\d+)?$/.test(query))return [];
      const hits=[];
      const bmw=explicit&&/^(\d{3}[DI])(?: XDRIVE)?(?: S| M SPORT| LUXURY)?$/.exec(title);
      const caption=/^([가-힣]+)\(/.exec(key(title));
      const parallel=caption&&!names.has(caption[1]);
      const coupe=/^([A-Z]{6,16}) (\d\.\d)L (COUPE|CONVERTIBLE)$/.exec(title);
      const distinct=/^[A-Z]{2,5}\d{2,3}[A-Z]{0,2}$/.test(query)&&!names.has(query);
      for(const make of makers){
        if(!badges.has(make))badges.set(make,byMaker.get(make).map(row=>({row,p:parts(row)})));
        for(const {row,p} of badges.get(make)){
          const match=variantMatch(p,query,make);
          // A stand-alone generic trim (Premium, Luxury, AWD, etc.) can
          // occur in a single row by accident. Require a distinct badge.
          const exact=distinct&&(p.grades.includes(query)||p.trims.includes(query)||
            p.grades.some(g=>p.trims.some(t=>g+t===query)));
          const series=bmw&&make==='BMW'&&p.grades.some(g=>g.startsWith(bmw[1]));
          const otherSide=caption&&(parallel||p.groups.includes(caption[1])||
            caption[1]===p.groups[0]+'하이브리드')&&parallelLabel(title,row);
          // The displacement AND body style must appear in the same badge.
          const english=key(row.model_group_eng_name);
          const bodyStyle=coupe&&english.length===coupe[1].length&&
            [...english].filter((c,i)=>c!==coupe[1][i]).length===1&&
            p.grades.some(g=>g.startsWith(coupe[2])&&g.endsWith(coupe[3]==='COUPE'?'쿠페':'컨버터블'));
          if(!match&&!exact&&!series&&!otherSide&&!bodyStyle)continue;
          hits.push({make,group:row.group||row.model_group_value,source:origin(row.origin||row.vehicle_origin)});
        }
      }
      return hits;
    }
    function match(text,manufacturer=''){
      const title=dash(text).replace(/\s*-\s*/g,'-')
        .replace(/\((?:HIGH|LOW)\.? *[2-9]인승\)$/u,'').trim();
      if(!title||title.length>160)return null;
      const candidates=manufacturer?[...(prefixes.get(compact(manufacturer))||[])]:null;
      if(candidates&&!candidates.length)return null;
      const allowed=m=>!candidates||candidates.includes(m);
      const words=title.split(' ');
      const soleMaker=prefixes.get(compact(title));
      if(!manufacturer&&soleMaker&&names.has(key(title))&&
         [...names.get(key(title)).keys()].some(m=>!soleMaker.has(m)))return null;
      const starts=[{at:0}];
      if(words[0]==='3MW'&&/^Z[1-9]$/u.test(words[1])&&allowed('BMW')&&brands.has('BMW'))starts.push({at:1,make:'BMW'});
      for(let i=1;i<Math.min(words.length,6);i++){
        const lead=compact(words.slice(0,i).join(''));
        for(const make of prefixes.get(lead)||[])if(allowed(make))starts.push({at:i,make});
      }
      // The maker and model can occupy one OCR word. Require a complete
      // catalogue title for the remainder, including its word boundaries.
      const first=compact(words[0]);
      for(const [prefix,makes] of prefixes){
        if(prefix.length<2||first.length<=prefix.length||!first.startsWith(prefix))continue;
        for(const make of makes)if(allowed(make))starts.push({at:0,make,rest:first.slice(prefix.length)});
      }
      function resolve(hits){
        if(hits.size!==1)return null;
        const [make,{origins,groups}]=[...hits][0];
        // A second name in brackets may contradict the first, or be the
        // platform code of another family. A shared prefix cannot settle it.
        for(const [,inner] of title.matchAll(/\(([^()]+)\)/gu)){
          const k=key(inner),other=names.get(k);
          if(other&&(!other.has(make)||![...other.get(make).groups].some(g=>groups.has(g))))return null;
          if(/^[A-Z]{1,2}\d{1,3}$/.test(k)){
            const platforms=byMaker.get(make).filter(r=>key(r.model||r.model_value).endsWith('('+k+')'));
            if(platforms.length&&!platforms.some(r=>groups.has(r.group||r.model_group_value)))return null;
          }
        }
        const group=one(groups),ids=codes.get(make).get(group);
        if(ids?.size>1)return null;
        return {make,group,familyCode:ids?one(ids):'',origin:one(origins),ambiguousOrigin:origins.size>1,labels:[...brands.get(make)]};
      }
      function collect(hits,make,entry){
        if(!hits.has(make))hits.set(make,{origins:new Set(),groups:new Set()});
        const hit=hits.get(make);
        for(const value of entry.origins)hit.origins.add(value);
        for(const group of entry.groups)if(group)hit.groups.add(group);
      }
      for(let end=words.length;end>0;end--){
        const hits=new Map();
        for(const {at,make,rest} of starts){
          if(at>=end||(!make&&end===1&&starts.some(s=>s.at>0)))continue;
          const k=key(rest?rest+words.slice(1,end).join(''):words.slice(at,end).join(''));
          if(!make&&/^\d+$/.test(k)&&end!==words.length)continue;
          if(/^[A-Z]{3}$/.test(k)&&/^\d{2,3}[A-Z]?$/.test(words[end]||'')&&
             names.get(k)?.has('벤츠')&&!names.get(k+words[end])?.has('벤츠'))continue;
          if(/^(?:BMW)?M?\d{3}[A-Z]{1,2}$/.test(k)&&/^(?:XDRIVE )?(?:GT|GRAN *TURISMO)(?: |$)/.test(words.slice(end).join(' ')))continue;
          for(const [m,entry] of names.get(k)||[]){
            if(!allowed(m)||make&&m!==make)continue;
            collect(hits,m,entry);
          }
        }
        if(hits.size)return resolve(hits);
      }
      // Isolated maker labels may supply a maker, never an arbitrary family.
      const lone=prefixes.get(compact(title));
      if(lone?.size===1){
        const make=one(lone);
        if(allowed(make))return {make,group:'',origin:'',ambiguousOrigin:false,labels:[...brands.get(make)]};
      }
      const hits=new Map();
      const branded=starts.filter(s=>s.make);
      for(const {make,at,rest} of branded.length?branded:starts){
        const body=rest?rest+words.slice(1).join(''):words.slice(at).join(' ');
        // Common OCR confusion in the last position of a BMW badge. Limit
        // to a catalogued code and supply only the series, not the engine.
        const bmw=make==='BMW'&&/^([1-8]\d)O([ID])(?: |$)/.exec(body);
        if(bmw){
          const entry=names.get(bmw[1]+'0'+bmw[2])?.get(make);
          if(entry&&!/GRAN *TURISMO|\bGT\b/.test(body))collect(hits,make,entry);
        }
        // A printed zero may be read as O in the fixed numeric position.
        // Keep the scan intact and use this evidence for the family alone.
        let lookup='';
        if(make==='볼보'&&/^(XC|S|V)\dO[BDT]\d(?: ?AWD)?$/.test(body))lookup=body.replace('O','0');
        if(make==='렉서스'&&/^[A-Z]{2}\d{2}OH$/.test(body))lookup=body.replace('O','0');
        const listed=lookup&&names.get(key(lookup))?.get(make);
        if(listed)collect(hits,make,listed);
        for(const v of lookupVariants(body,make?[make]:candidates||brands.keys(),!!make)){
          collect(hits,v.make,{origins:v.source?[v.source]:[],groups:[v.group]});
        }
      }
      return resolve(hits);
    }
    return Object.freeze({match});
  }
  let source,version,index;
  function classify(name,manufacturer=''){
    const db=root.SnoteVehicleCatalog;
    if(!db)return null;
    if(db!==source||db.version()!==version||!index){
      const rows=db.rows();
      if(!rows.length)return null;
      index=create(rows);source=db;version=db.version();
    }
    return index.match(name,manufacturer);
  }
  // Only a unique catalogue row may supply a trim. No first-row default,
  // manufacture-year inference, or number substitution in a model code.
  function detail(name,manufacturer='',db=root.SnoteVehicleCatalog){
    if(!db||!clean(name))return null;
    const rows=db.rows(),brand=db===root.SnoteVehicleCatalog?classify(name,manufacturer):create(rows).match(name,manufacturer);
    if(!brand?.group||manufacturer&&!sameMaker(brand,manufacturer))return null;
    const group=rows.filter(r=>r.make===brand.make&&r.group===brand.group&&
      (!brand.familyCode||familyCode(r)===brand.familyCode));
    if(!group.length)return null;
    const norm=value=>{
      let s=variant(value);
      if(brand.make==='테슬라')s=s.replace(/MODEL([3YSX])/g,'모델$1').replace(/^(롱레인지|퍼포먼스)AWD$/,'$1');
      return s;
    };
    const titles=new Set([norm(name)]);
    for(const label of brand.labels)if(norm(name).startsWith(norm(label)))titles.add(norm(name).slice(norm(label).length));
    // A bare powertrain can coincide with the complete grade of the
    // original generation while also describing several later generations.
    const powerOnly=parts(group[0]).groups.some(label=>[...titles].some(t=>
      t.startsWith(label)&&/^(?:하이브리드|EV|HEV|PHEV|BEV|FCEV|디젤|가솔린|LPG)$/.test(t.slice(label.length))));
    if(powerOnly)return {make:brand.make,group:brand.group,familyCode:brand.familyCode,
      generation:one(new Set(group.map(r=>r.model))),grade:'',subgrade:'',id:''};
    const exact=[],models=new Set();
    for(const row of group){
      const g=norm(row.model),p=parts(row);
      // The original generation often has exactly the family name. Seeing
      // the latter alone doesn't establish that the car is the oldest one.
      if(g!==norm(row.group)&&p.models.some(label=>titles.has(label)))models.add(row.model);
      if(!row.grade)continue;
      const grade=norm(row.grade+(row.subgrade||''));
      const labels=[row.model,row.group,row.model_group_eng_name].filter(Boolean).map(norm);
      if(labels.some(label=>titles.has(label+grade))||
        [...titles].some(title=>variantMatch(p,title,brand.make)==='full'))exact.push(row);
    }
    const hits=exact.length?exact:group.filter(r=>models.has(r.model));
    const generation=one(new Set((hits.length?hits:group).map(r=>r.model)));
    const trim=exact.length===1?exact[0]:null;
    return {make:brand.make,group:brand.group,familyCode:brand.familyCode,generation,grade:trim?.grade||'',subgrade:trim?.subgrade||'',id:trim?.id||''};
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
  function noticeFuel(row,fuel){
    if(!row.eco)return /^(?:휘발유(?:\(무연\))?|가솔린|경유|디젤|LPG|엘피지)$/u.test(fuel);
    return key(row.fuel)===fuel||key(row.fuel)==='하이브리드'&&/^하이브리드\((?:휘발유|경유|LPG|엘피지)\+전기\)$/u.test(fuel);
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
      (fuel?noticeFuel(r,fuel):!r.eco));
    return matches?country:'';
  }
  // Search by the printed type code alone. A complete, unanimous response
  // can disambiguate the catalogue family, never supply OCR text, an
  // identifier, a trim, a tax value, or an attachment authorization.
  async function familyByFormat(data,lookup,search){
    const type=category(data.vehicleType),format=clean(data.registrationFormat);
    if(!type||!data.engineType||!format||!/(?=.*\d)(?=.*[A-Z])^[A-Z0-9-]{4,24}$/i.test(format))return null;
    const result=await search({category:type,year:2027,origin:'',make:'',name:'',format,fuel:''});
    const rows=result?.candidates;
    if(result?.strict||result?.formatMissing||!rows?.length||rows.length!==result.total)return null;
    const families=new Map(),fuel=key(data.fuelType);
    for(const row of rows){
      if(row.kind!=='format'||clean(row.format)!==format||row.category!==type||!row.make||!row.name||
        (fuel&&!noticeFuel(row,fuel))||(data.model&&key(data.model)!==key(row.name))||
        (data.origin&&origin(data.origin)!==origin(row.origin)))return null;
      const hit=lookup(row.name,row.make);
      if(!hit?.group||data.manufacturer&&!sameMaker(hit,data.manufacturer))return null;
      const {make,group,familyCode}=hit;
      families.set(familyCode||JSON.stringify([make,group]),{make,group,familyCode});
    }
    return families.size===1?families.values().next().value:null;
  }
  async function enrich(fields,options={}){
    const data={...fields},derived={};
    if((!data.model&&!data.registrationFormat)||data.conflicts?.length)return {data,derived};
    if(!options.index){
      try{
        if(!root.SnoteVehicleCatalog)await root.SnoteFeatures?.load('catalog');
        await root.SnoteVehicleCatalog?.ready;
      }catch{return {data,derived};}
    }
    const lookup=options.index?options.index.match:classify;
    const brand=lookup(data.model,data.manufacturer);
    if(!brand){
      try{
        const read=options.search||(query=>root.SnoteVehiclePriceLookup.verifiedSearch(
          query,root.snoteVehicleTaxonomyBridge,root.SnoteVehicleStandardValue.rules));
        const family=await familyByFormat(data,lookup,read);
        if(family)return {data,derived,family};
      }catch{/* Optional catalogue evidence. Leave the form unchanged. */}
      return {data,derived};
    }
    if(data.manufacturer&&!sameMaker(brand,data.manufacturer))return {data,derived};
    if(!data.manufacturer){data.manufacturer=brand.make;derived.manufacturer='차량분류표';}
    if(!brand.group)return {data,derived};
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
  // The signed catalog is immutable. Only the company-specific association
  // between a printed format and a catalog family is learned.
  function formatKey(value){
    const s=key(value),flat=s.replace(/[.+/-]/g,'');
    if(!/^[A-Z0-9][A-Z0-9.+/-]{1,29}$/.test(s)||/\d{7}/.test(s)||
       /^[A-Z0-9]{13}\d{4}$/.test(flat)||/^\d{7,}$/.test(flat))return '';
    return s;
  }
  // Only the caller's visible vehicle records are eligible. These keys never
  // leave the device. Preserve the entire badge, engine and trim in a title.
  function titleKey(input){
    const title=variant(input)
      .replace(/^(?:MERCEDESBENZ|MERCEDES|BENZ|메르세데스벤츠)/u,'벤츠')
      .replace(/^(?:JEEP|짚)/u,'지프').replace(/^비엠더블유/u,'BMW')
      .replace(/^AUDI/u,'아우디').replace(/^TESLA/u,'테슬라');
    if(clean(input).length>85||title.length<2||title.length>85||!/[A-Z가-힣]/u.test(title)||
       /[<>@]|\d{7}|[A-Z0-9]{13}\d{4}|\d{2,3}[가-힣]\d{4}|주민|주소|소유자|차대번호/u.test(title))return '';
    return title;
  }
  const fullVin=value=>{
    const v=key(value);
    return /^[A-HJ-NPR-Z0-9]{13}\d{4}$/.test(v)&&/[A-Z]/.test(v)?v:'';
  };
  const plateKey=value=>{
    const v=key(value).replace(/-/g,'');
    return /^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/.test(v)?v:'';
  };
  // A partial OCR result can only select an existing VIN. Both reads must
  // contain the serial and the first three characters, in the right order.
  function supportsVin(vin,partial){
    if(typeof partial!=='string'||!/^[A-HJ-NPR-Z0-9]{8,12}\d{4}$/.test(partial)||
       !vin.startsWith(partial.slice(0,3))||!vin.endsWith(partial.slice(-6)))return false;
    let i=3;
    for(const letter of partial.slice(3,-6)){
      i=vin.indexOf(letter,i);
      if(i<0||i>=11)return false;
      i++;
    }
    return true;
  }
  function crossCheck(input,records,partial=[]){
    const empty={fill:{},note:'',blocked:false};
    const blocked={fill:{},note:'기존 차량 기록과 등록증 정보가 달라 자동 보완을 보류했습니다.',blocked:true};
    if(!input||input.conflicts?.length||!Array.isArray(records)||!records.length)return empty;
    const vin=fullVin(input.vin),plate=plateKey(input.plate),title=titleKey(input.model);
    const format=formatKey(input.registrationFormat);
    if(input.vin&&!vin||input.plate&&!plate||input.model&&!title||input.registrationFormat&&!format||
       !vin&&!(plate&&title&&format&&Array.isArray(partial)&&partial.length>=2))return empty;
    const matches=[],cohort=[];
    for(const car of records){
      if(!car?.id)continue;
      const id=fullVin(car.vin),number=plateKey(car.plate);
      const exact=!!(vin&&vin===id||plate&&plate===number);
      if(!exact&&(!vin||!id||id.slice(0,8)!==vin.slice(0,8)))continue;
      const facts=car.registrationEvidence;
      const model=clean(facts?.name),registrationFormat=clean(car.registrationFormat||facts?.format);
      const row={id,number,model,registrationFormat,title:titleKey(model),format:formatKey(registrationFormat)};
      if(facts?.format&&car.registrationFormat&&formatKey(facts.format)!==row.format){
        if(exact)return blocked;
        continue;
      }
      if(facts?.assisted){
        // Identity conflicts still veto a suggestion. Never count an inferred
        // title/format as an independent observation on another document.
        if(exact)return blocked;
        continue;
      }
      if(exact)matches.push(row);
      else if(row.title&&row.format&&(!title||title===row.title)&&(!format||format===row.format))cohort.push(row);
    }
    const makeFits=model=>{
      if(!input.manufacturer)return true;
      const brand=classify(model,input.manufacturer);
      return !!brand&&sameMaker(brand,input.manufacturer);
    };
    if(matches.length){
      if(matches.length!==1)return blocked;
      const row=matches[0],fill={};
      if(vin&&row.id&&vin!==row.id||plate&&row.number&&plate!==row.number||
         title&&row.title&&title!==row.title||format&&row.format&&format!==row.format)return blocked;
      if(!vin){
        if(!row.id||row.title!==title||row.format!==format||!makeFits(row.model)||
           !partial.every(v=>supportsVin(row.id,v)))return empty;
        fill.vin=row.id;
      }else if(row.id===vin&&makeFits(row.model||input.model)){
        if(!title&&row.title)fill.model=row.model;
        if(!format&&row.format)fill.registrationFormat=row.registrationFormat;
      }
      if(Object.keys(fill).length)return {fill,note:'동일 차량의 등록 기록',blocked:false};
      // The matching car may itself have a blank. It neither votes nor
      // prevents comparison with five *other* complete vehicles.
      if(!vin||row.id!==vin||!makeFits(row.model||input.model))return empty;
    }
    // Prefixes identify a range of vehicles, never a serial number. Demand
    // the other printed field and agreement on the exact remaining value.
    if(!vin||!!title===!!format||cohort.length<5)return empty;
    const unique=new Map(),plates=new Map();
    for(const row of cohort){
      const prior=unique.get(row.id);
      if(prior&&(prior.title!==row.title||prior.format!==row.format)||
         row.number&&plates.has(row.number)&&plates.get(row.number)!==row.id)return empty;
      unique.set(row.id,row);
      if(row.number)plates.set(row.number,row.id);
    }
    const rows=[...unique.values()],first=rows[0];
    if(rows.length<5||rows.some(r=>r.title!==first.title||r.format!==first.format)||!makeFits(first.model))return empty;
    const fill=title?{registrationFormat:first.registrationFormat}:{model:first.model};
    return {fill,note:'차대번호 앞 8자리와 '+(title?'차명':'형식')+'이 같은 '+rows.length+'대 일치',blocked:false};
  }
  function vehicleKeys(fields,company){
    const token=async value=>{
      const bytes=new TextEncoder().encode('snote-format-v1|'+company+'|'+value);
      const hash=await root.crypto.subtle.digest('SHA-256',bytes);
      return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
    };
    const vin=key(fields.vin).replace(/-/g,''),plate=key(fields.plate).replace(/-/g,'');
    return Promise.all([
      /^[A-HJ-NPR-Z0-9]{13}\d{4}$/.test(vin)&&/[A-Z]/.test(vin)?token(vin):null,
      /^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/.test(plate)?token(plate):null
    ]);
  }
  function knownFamily(code){
    if(!code||!root.SnoteVehicleCatalog)return null;
    const family=new Map();
    for(const row of root.SnoteVehicleCatalog.rows())if(familyCode(row)===code){
      const {make,group}=row;
      if(!make||!group||/^기타/.test(make))return null;
      family.set(JSON.stringify([make,group]),{make,group,familyCode:code});
    }
    return family.size===1?family.values().next().value:null;
  }
  // A scan casts at most one vote, based on its independently read name.
  // The learned answer is never fed back into this call as a new vote.
  async function compareFormat(fields,{valid=()=>true,official=null}={}){
    const empty={family:null,blocked:false,learned:false,note:''};
    const bridge=root.snoteVehicleTaxonomyBridge,format=formatKey(fields.registrationFormat);
    if(!format||fields.conflicts?.length||!bridge?.format||!valid())return empty;
    try{
      const ctx=bridge.context();
      if(!ctx?.canWrite)return empty;
      const live=()=>valid()&&bridge.context()?.key===ctx.key;
      const direct=classify(fields.model,fields.manufacturer);
      const own=direct?.group?direct.familyCode:null;
      const [vin,plate]=await vehicleKeys(fields,ctx.company_id);
      if(!live())return empty;
      const answer=await bridge.format(ctx,{p_format:format,p_vin_key:vin,p_plate_key:plate,p_family_code:own||null});
      if(!live())return empty;
      const n=answer?.sampleCount,top=answer?.topCount;
      if(!Number.isSafeInteger(n)||!Number.isSafeInteger(top)||top<0||n<top)return empty;
      const family=n>=5&&top*2>n?knownFamily(answer.familyCode):null;
      if(!family)return {...empty,note:n<5?'형식 표본 '+n+'/5대':'형식 표본 '+n+'대 · 과반수 대기'};
      const brand=direct||classify(family.group,family.make);
      const conflict=own&&family.familyCode!==own||official&&
        (official.group!==family.group||official.make!==family.make)||
        brand&&brand.make!==family.make||fields.manufacturer&&(!brand||!sameMaker(brand,fields.manufacturer));
      const note='형식 표본 '+n+'대 중 '+top+'대 일치';
      if(conflict)return {...empty,blocked:true,note:note+' · '+family.make+' '+family.group+'와 등록증 정보가 달라 자동 선택을 보류했습니다.'};
      return {family,blocked:false,learned:!own&&!official,note};
    }catch{
      return {...empty,note:valid()?'형식 기록을 대조하지 못했습니다.':''};
    }
  }
  // Call only after an acknowledged vehicle write. The database rechecks
  // the saved vehicle, membership and catalog pair before changing a vote.
  async function confirmFormat(car,ctx){
    const bridge=root.snoteVehicleTaxonomyBridge,format=formatKey(car.registrationFormat);
    if(!car.id||!format||!car.make||!car.group||!bridge?.format||!ctx?.canWrite)return false;
    try{
      const rows=root.SnoteVehicleCatalog.rows().filter(r=>r.make===car.make&&r.group===car.group);
      const code=one(new Set(rows.map(familyCode)));
      if(!code)return false;
      const [vin,plate]=await vehicleKeys(car,ctx.company_id);
      if((!vin&&!plate)||bridge.context()?.key!==ctx.key)return false;
      const result=await bridge.format(ctx,{p_format:format,p_vin_key:vin,p_plate_key:plate,p_family_code:code,p_car_id:car.id});
      return result?.recorded===true;
    }catch{return false;}
  }
  function excludedTruck(row){
    return [row?.name,row?.model,row?.group].some(name=>
      /^(?:(?:현대|기아)(?:자동차)?\s*)?(?:포터\s*(?:2|II)|봉고\s*(?:3|III))(?![A-Z0-9])/i.test(clean(name))
      &&!/미니버스|승합/.test(clean(name)));
  }
  return Object.freeze({create,classify,detail,enrich,exactRows,excludedTruck,compareFormat,confirmFormat,crossCheck});
});
