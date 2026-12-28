/* Generation references are display-only. Do not insert them into car or media data. */
(()=>{
 'use strict';
 if(window.SnoteModelImages)return;
 const text=value=>typeof value==='string'?value.replace(/\s+/gu,' ').trim():'';
 const compact=value=>text(value).normalize('NFKC').toLowerCase().replace(/[\s().·_-]+/gu,'');
 const makers=new Map(Object.entries({
  benz:'벤츠',mercedesbenz:'벤츠',메르세데스벤츠:'벤츠',bmw:'BMW',tesla:'테슬라',
  toyota:'도요타',토요타:'도요타',mini:'미니',audi:'아우디',porsche:'포르쉐',
  쉐보레:'쉐보레(GM대우)',kgm:'KG모빌리티(쌍용)',쌍용:'KG모빌리티(쌍용)',
  르노:'르노코리아(삼성)',르노삼성:'르노코리아(삼성)',르노코리아:'르노코리아(삼성)'
 }));
 // Older imports stored a generation in the title or included a chassis code.
 // Only recover explicit identities. Never submit a free-form title to the RPC.
 const titleRules=[
  ['테슬라',/^(?:tesla|테슬라)?(?:new|뉴)?(?:모델|model)([y3sx])(?=롱레인지|longrange|퍼포먼스|performance|스탠다드|rwd|awd|하이랜드|주니퍼|highland|juniper|plaid|플래드|프리미엄|$)/,'모델 '],
  ['기아',/^(?:기아|kia)?(ev[369])(?=롱레인지|스탠다드|gt|어스|에어|2wd|4wd|$)/,''],
  ['BMW',/^(?:bmw)?(z4g29|5시리즈g30|5시리즈g60|3시리즈g20|x5g05|x3g45|x6g06|x7g07)/,''],
  ['벤츠',/^(?:메르세데스벤츠|벤츠|mercedesbenz)?(e클래스w213|e클래스w214|s클래스w223|c클래스w206|eqbx243)/,''],
  ['포르쉐',/^(?:포르쉐|porsche)?(718박스터|718boxster|718카이맨|타이칸|taycan|카이엔po536)/,'']
 ];
 function catalogSpec(car){
  if(!car)return '';
  const ref=car.taxonomyCatalogRef;
  const current=ref?.datasetVersion==='bravi-20261210-v1'&&/^bravi-[0-9a-f]{24}$/.test(ref.researchId);
  let make=text(car.make||car.brand||ref?.make),family=text(car.group||ref?.group);
  make=makers.get(compact(make))||make;
  let generation=text(car.generation||ref?.model),grade=text(car.grade),subgrade=text(car.subgrade);
  const title=compact(car.model),year=Number(String(car.manufactureYearMonth||car.year||'').slice(0,4));
  const shape=[generation,grade,subgrade,car.model].map(compact).join('|');
  if(!current){
   if(/하이루프|하이리무진|휠체어|캠핑|어린이|특장|앰뷸런스/.test(shape))return '';
   generation=generation.replace(/\s*\((?:19|20)\d\d(?:-\d\d)?\s*(?:공식 가격표|출시)\)$/,'').trim();
   if(!generation||!make){
    for(const [brand,pattern,prefix] of titleRules){
     if(make&&make!==brand)continue;
     const hit=title.match(pattern);
     if(hit){make=brand;generation=prefix+hit[1].toUpperCase();break;}
    }
   }
   if(!generation)generation=family;
   if(!family&&make==='기아'&&/^EV[369]$/i.test(generation))family=generation;
   const gen=compact(generation);
   if(make==='테슬라'){
    const model=[generation,family].map(v=>compact(v).match(/^(?:뉴|new)?(?:모델|model)([y3sx])/)).find(Boolean);
    if(model)generation='모델 '+model[1].toUpperCase();
    family=generation;
    if(compact(grade)==='plaid')grade='플래드';
   }else if(make==='포르쉐'){
    if(/^(718박스터|718boxster)(982)?$/.test(gen)){generation='718 박스터';family='718';}
    if(gen==='taycan'){generation='타이칸';family='타이칸';}
    if(gen==='카이엔p0536')generation='카이엔 (PO536)';
   }else if(make==='기아'){
    if(gen==='타스만tk')generation='타스만';
    if(/^더뉴모하비디젤30[24]wd$/.test(gen))generation='더 뉴 모하비';
    if(/^(?:더뉴기아|더뉴)?레이(?:ev)?$/.test(gen))family='레이';
    generation=generation.replace(/^(\d세대)\s*(카니발|쏘렌토|스포티지|K[3579])$/i,'$2 $1');
   }else if(make==='벤츠'){
    if(gen==='glb'&&year>=2020&&year<=2025)generation='GLB-클래스 X247';
    if(gen==='클래스w213'||gen==='w213')generation='E-클래스 W213';
   }
  }
  const spec={make,family,generation,grade,subgrade,id:current?ref.researchId:'',version:current?ref.datasetVersion:''};
  if(!current)spec.legacy=true;
  const gen=compact(generation);
  if(make==='테슬라'){
   // The same generation can use a facelift as a labeled reference. The
   // long-wheelbase Y L has a different body. "Y Long Range" is a regular Y.
   if(/(?:모델|model|\||^)yl(?!ongrange)|롱휠베이스|장축|2세대/.test(shape)||/^l(?:awd|프리미엄|$)/.test(compact(grade)))return '';
   if(gen==='모델y'&&(!year||year>=2020&&year<=2028))spec.variant='juniper';
   if(gen==='모델3'&&(!year||year>=2017&&year<=2028))spec.variant='highland';
   if(gen==='모델s')spec.variant='model-s';
  }
  if(make==='기아'){
   if(/^스포티지5세대(?:하이브리드)?$/.test(gen))spec.variant='nq5';
   if(/^(?:더뉴)?모하비$/.test(gen))spec.variant='hm';
   if(/^(?:더뉴기아|더뉴)?레이(?:ev)?$/.test(gen)&&grade&&!/밴|van|휠체어|리프트|특장|캠핑/.test(shape))spec.variant='tam-car';
  }
  if(!current){
   if(make==='벤츠'&&gen==='e클래스w213'&&!/쿠페|카브리|왜건|에스테이트|웨건|컨버터블|coupe|cabrio|wagon/.test(shape))spec.variant='w213-sedan';
   if(make==='포르쉐'){
    if(gen==='카이엔po536'&&!/쿠페|coupe/.test(shape))spec.variant='cayenne-suv';
    if(gen==='타이칸'&&!/투리스모|turismo|크로스|스포츠투어/.test(shape))spec.variant='taycan-sedan';
    if(gen==='718박스터'&&!/스파이더|spyder/.test(shape))spec.variant='boxster';
   }
  }
  if(!make||!generation||Object.values(spec).some(s=>typeof s==='string'&&s.length>240))return '';
  return spec;
 }
 function similarPhoto(car){
  const ref=car?.taxonomyCatalogRef;
  const name=[car?.make,car?.brand,ref?.make,car?.group,ref?.group,car?.model,car?.generation,ref?.model,car?.grade,car?.subgrade].map(compact).join('|');
  // Display-only substitutes. Specific models take precedence over body words in a trim.
  if(/카니발/.test(name))return '0001';
  if(/(?:스포티지|sportage)/.test(name))return '0170';
  if(/e클래스|w213/.test(name))return '0002';
  if(/glc/.test(name))return '0133';
  if(/xc60/.test(name))return '0168';
  if(/코나/.test(name))return '0114';
  if(/골프|golf/.test(name))return '0270';
  if(/씨라이언|시라이언|sealion/.test(name))return '0362';
  if(/씰|씨일|byd실|seal/.test(name))return '0726';
  if(/캐시카이|캐쉬카이|qashqai|엑스트레일|xtrail/.test(name))return '0864';
  if(/g26|4시리즈그란쿠페/.test(name))return '0272';
  if(/(?:^|\||벤츠|benz|마이바흐|maybach)(?:s클래스|sclass|에스클래스|s[34567]00|s[456]50|s580|w22[123])/.test(name))return '0024';
  if(/(?:^|\||벤츠|benz)cle(?:클래스|class|카브리|cabrio|c236|[0-9]|\||$)/.test(name))return '0155';
  if(/모델y|modely|(?:^|\||tesla|테슬라)yl(?:\||$)/.test(name))return '0034';
  if(/모델3|model3|하이랜드/.test(name))return '0473';
  if(/레이밴|레이van|(?:^|\||기아|kia|뉴)(?:레이|ray)(?:ev|\||$)/.test(name))return '0023';
  if(/gla|eqa|h247/.test(name))return '0345';
  if(/ix3/.test(name))return '0813';
  if(/rav4|라브4|라브포/.test(name))return '0909';
  if(/클럽맨|clubman/.test(name))return '0700';
  if(/ev9|이브이나인/.test(name))return '0210';
  if(/ev5/.test(name))return '0166';
  if(/렉스턴스포츠|무쏘스포츠|칸픽업|픽업|pickup|트럭|용달|봉고|포터|라보|타이탄|프론티어/.test(name))return '0267';
  if(/그레이스|프레지오|이스타나|다마스|카고|화물|cargo|스타렉스/.test(name))return '0025';
  if(/스프린터|르노마스터|[|]마스터[|]|캠핑카|구급차|앰뷸런스|미니버스|승합차/.test(name))return '0337';
  if(/카렌스|트라제|카스타|산타모|레조|라비타|xtrek|세닉/.test(name))return '0130';
  if(/카니발|로디우스|코란도투리스모|세레나|엘그란드|퀘스트|알파드|시에나|미니밴|minivan|mpv/.test(name))return '0001';
  if(/스타리아|승합|밴|(?:^|\||cargo)van/.test(name))return '0373';
  if(/렉스턴|무쏘|카이런|갤로퍼|테라칸|레토나|알마다|대형suv/.test(name))return '0054';
  if(/텔루라이드|팰리세이드|펠리세이드|아카디아/.test(name))return '0121';
  if(/qm5|윈스톰|캡티바|필랑트|싼타페|산타페/.test(name))return '0036';
  if(/쥬크|주크|소형suv|소형크로스오버/.test(name))return '0311';
  if(/suv|cuv|크로스오버|crossover|오프로더|스포츠유틸리티/.test(name))return '0170';
  if(/왜건|웨건|왜곤|웨곤|wagon|아반트|avant|투어링|슈팅브레이크/.test(name))return '0324';
  if(/마티즈|티코|비스토|아토스|모닝|스파크|경차/.test(name))return '0087';
  if(/리프|조에|해치백|hatchback|씨드|클릭|5도어/.test(name))return '0320';
  if(/컨버터블|카브리|로드스터|오픈카|convertible|cabrio|roadster|z3|z8/.test(name))return '0281';
  if(/쿠페|coupe|콜벳|투스카니|티뷰론|스포츠카|gtr|350z/.test(name))return '0527';
  if(/오피러스|다이너스티|체어맨|대형세단|리무진/.test(name))return '0068';
  if(/포르테|쎄라토|세피아|라세티|엘란트라|누비라|준중형/.test(name))return '0013';
  if(/로체|옵티마|토스카|쏘나타|소나타|중형세단/.test(name))return '0079';
  if(/전기세단|전기차|전기자동차|electric/.test(name))return '0726';
  return '0005';
 }
 function key(car){
  if(!car)return '';
  const fallback=similarPhoto(car);
  const value=JSON.stringify({...catalogSpec(car),fallback});
  return new TextEncoder().encode(value).length<=1800?value:JSON.stringify({fallback});
 }

 // Share lookups across desktop/mobile projections and the current page only.
 let session=null;
 const bridge=()=>window.snoteVehicleTaxonomyBridge;
 function reset(){
  if(!session)return;
  for(const resolve of session.queue.values())resolve('');
  session=null;
 }
 function current(s){return s===session&&s.context.key===bridge()?.context?.()?.key;}
 async function flush(s){
  if(!current(s)){if(session===s)reset();return;}
  if(s.running)return;
  s.running=true;
  try{
   while(s.queue.size&&current(s)){
    const work=Array.from(s.queue).slice(0,16);
    for(const [key] of work)s.queue.delete(key);
    const results=new Map();
    let ok=false;
    try{
     const response=await bridge().modelImages(s.context,work.map(([key])=>JSON.parse(key)));
     if(Array.isArray(response)&&current(s)){
      for(const row of response){
       if(!Number.isInteger(row?.idx)||row.idx<0||row.idx>=work.length)continue;
       const data=row.webp;
       if(typeof data==='string'&&data.length<=65536&&/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(data))
        results.set(row.idx,{src:'data:image/webp;base64,'+data,similar:row.similar===true});
      }
      ok=true;
     }
    }catch{/* Keep the original placeholder on transient or permission errors. */}
    work.forEach(([k,resolve],i)=>{
     if(!ok)s.cache.delete(k);
     resolve(results.get(i)||'');
    });
    while(s.cache.size>128)s.cache.delete(s.cache.keys().next().value);
   }
  }finally{
   s.running=false;
   if(!current(s)&&session===s)reset();
  }
 }
 function resolveImage(k){
  const context=bridge()?.context?.();
  if(!k||!context?.key||!bridge().modelImages)return Promise.resolve('');
  if(session?.context.key!==context.key){
   reset();session={context,cache:new Map(),queue:new Map(),running:false};
  }
  const s=session;
  if(!s.cache.has(k)){
   s.cache.set(k,new Promise(resolve=>s.queue.set(k,resolve)));
   if(s.queue.size===1&&!s.running)queueMicrotask(()=>flush(s));
  }
  return s.cache.get(k).then(src=>current(s)?src:'');
 }
 async function lookup(k){return (await resolveImage(k))?.src||'';}
 function describe(img,result,generation){
  const label=result.similar?'유사 차량':'참고 이미지';
  img.dataset.modelImage=result.similar?'similar':'reference';
  img.title=label+' · 실제 차량과 외관이 다를 수 있습니다';
  img.alt='차종 기본 이미지 · '+label+(generation?' · '+generation:'');
 }
 function apply(img,k){
  if(!k||!img?.isConnected||img.hasAttribute('data-model-image'))return;
  const before=img.getAttribute('src');
  img.dataset.modelKey=k;
  void resolveImage(k).then(result=>{
   const src=result?.src;
   if(!src||!img.isConnected||img.dataset.modelKey!==k||img.getAttribute('src')!==before)return;
   const oldAlt=img.alt;
   img.onerror=()=>{
    img.onerror=null;
    if(img.getAttribute('src')!==src)return;
    delete img.dataset.modelImage;img.alt=oldAlt;img.removeAttribute('title');img.src=before;
   };
   describe(img,result,JSON.parse(k).generation);
   img.src=src;
  });
 }
 function scan(host){
  if(!host)return;
  for(const img of host.querySelectorAll('img[data-model-key]:not([data-model-image])'))apply(img,img.dataset.modelKey);
 }
 window.addEventListener('snote:auth-reset',reset);
 window.addEventListener('snote:social-context-changed',event=>{
  if(event.detail?.reason==='ready')scan(document.getElementById('list-screen'));
 });
 window.SnoteModelImages=Object.freeze({key,lookup,resolveImage,describe,scan,apply,reset});
})();
