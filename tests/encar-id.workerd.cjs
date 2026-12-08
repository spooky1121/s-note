'use strict';
// Compile the actual Pages route before running. All search, extraction, Auth
// and telemetry traffic terminates in this local fixture worker; real I/O=0.
// NODE_PATH=/path/to/tools/node_modules node tests/encar-id.workerd.cjs <pages-build>
const assert=require('node:assert/strict'),fs=require('node:fs');
const{Miniflare,Response:WorkerResponse,convertV4MiniflareOptions}=require('miniflare');
const ORIGIN='https://native-id-api.example',USER='11111111-1111-4111-8111-111111111111',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JWT='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c2lnbmF0dXJl',PLATE='12가3456',ID='43123456',SECOND_PLATE='28오6877',SECOND_ID='43156966';
const SEARCH_KEY='synthetic-index-key',SERVICE_KEY='synthetic-service-key',VIN='KMHXX00XXPU000001';
const SOURCE_LINK_CASES={
 senat_source_home:['https://senatcars.ru/'],
 senat_source_unsupported:['https://www.senatcars.ru/vehicles/synthetic-example?q=synthetic&sort=desc#photos'],
 senat_source_china:['http://senatcars.ru/china/car/synthetic-model-8675309?view=full#gallery'],
 senat_source_dedup:['https://senatcars.ru/','https://senatcars.ru/','http://senatcars.ru/china/car/synthetic-model-8675309?view=full#gallery'],
 senat_source_max:['https://senatcars.ru/','https://www.senatcars.ru/vehicles/synthetic-example?q=synthetic&sort=desc#photos','http://senatcars.ru/china/car/synthetic-model-8675309?view=full#gallery'],
 senat_source_wrong_batch:['https://senatcars.ru/vehicles/synthetic-example?q=synthetic#photos'],
 senat_source_credentials:['https://user:pass@senatcars.ru/vehicles/synthetic-example'],
 senat_source_port:['https://senatcars.ru:443/vehicles/synthetic-example'],
 senat_source_spoof:['https://senatcars.ru.evil.invalid/vehicles/synthetic-example'],
 senat_source_subdomain:['https://evil.senatcars.ru/vehicles/synthetic-example'],
 senat_source_control:['https://senatcars.ru/vehicles/synthetic\nexample'],
 senat_source_bad_percent:['https://senatcars.ru/vehicles/%ZZ'],
 senat_source_sensitive:['https://senatcars.ru/search?token=PRIVATE_TOKEN'],
 senat_source_protocol:['javascript:alert(1)'],
 senat_source_oversize:['https://senatcars.ru/'+'x'.repeat(2048)]
};
const validSourceLinkModes=new Set(['senat_source_home','senat_source_unsupported','senat_source_china','senat_source_dedup','senat_source_max']);
const expectedSourceLinks=mode=>validSourceLinkModes.has(mode)?[...new Set(SOURCE_LINK_CASES[mode])].map(url=>({source:'senat',url})):[];
const AUTH_ENV={SUPABASE_URL:'https://native-id-auth.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public-key',SUPABASE_SERVICE_ROLE_KEY:SERVICE_KEY},ENV={...AUTH_ENV,TAVILY_API_KEY:SEARCH_KEY};
const fixture=publishers=>`
const PLATE=${JSON.stringify(PLATE)},ID=${JSON.stringify(ID)},SECOND_PLATE=${JSON.stringify(SECOND_PLATE)},SECOND_ID=${JSON.stringify(SECOND_ID)};
const SOURCE_LINK_CASES=${JSON.stringify(SOURCE_LINK_CASES)},VIN=${JSON.stringify(VIN)};
const HOSTS=${JSON.stringify(publishers.map(row=>row.host))},INITIAL_HOSTS=HOSTS.slice(0,7),TRUST_ALIASES=['rnd.trust-encar.ru','sochi.trust-encar.ru','lipetsk.trust-encar.ru','kazan.trust-encar.ru','encar.cbg.ru'];
const TRUST='https://encar.spb.ru/auto/76543210/',ALOKAR='https://alokar-cars.com/apicars/car/76543210/',MAKINA='https://makinakorea.com/al/makina/synthetic-vehicle',SENAT='https://senatcars.ru/korean/car/synthetic-vehicle-76543210',AUTO='https://autopotok.kg/catalog/korea/76543210';
let mode='found',stats;const reset=()=>{stats={auth:0,members:0,searches:[],extracts:[],events:[],unexpected:[],browserCalls:0,nativeCalls:0};};reset();
const raw=(plate,id,kind='link')=>'# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\n\\n'+(kind==='label'?'Encar ID: '+id:kind==='lot'?'Lot number: '+id:kind==='photo'?'![Vehicle](https://ci.encar.com/carpicture05/pic'+id.slice(0,4)+'/'+id+'_001.jpg?cg=Center&cw=1160&ch=653)':kind==='none'?'Local record only':'[Original Encar](https://fem.encar.com/cars/detail/'+id+')')+'\\n';
const entry=(url,plate=PLATE,id=ID,kind='link')=>({url,title:'Synthetic vehicle',content:'Indexed '+plate,raw_content:raw(plate,id,kind)});
const photo=(id,view)=>'https://ci.encar.com/carpicture05/pic'+id.slice(0,4)+'/'+id+'_'+String(view).padStart(3,'0')+'.jpg';
const encoded=(value,urlSafe=true)=>{const value64=btoa(value).replace(/=+$/g,'');return urlSafe?value64.replace(/\\+/g,'-').replace(/\\//g,'_'):value64;};
const wrapped=(id,view,urlSafe=true)=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view),urlSafe)+'.webp';
function records(group){
 const first=group===0,second=mode==='second_plate'||mode==='senat_doc_second_plate'||mode==='auto_publisher_second_plate',plate=second?SECOND_PLATE:PLATE,id=second?SECOND_ID:ID;
 if(mode==='empty')return [];
 if(mode==='unknown_domain')return first?[entry('https://foreign.invalid/car/76543210')]:[];
 if(mode==='blocked_domain')return first?[entry('https://gloar-data.com/en/lot/synthetic')]:[];
 if(mode==='bad_url')return first?[entry('https://encar.spb.ru@foreign.invalid/auto/76543210')]:[];
 if(mode==='path_only')return first?[entry(TRUST,plate,id,'none')]:[];
 if(mode==='wrong_plate')return first?[entry(TRUST,'34나5678',id)]:[];
 if(mode==='snippet_only')return first?[{url:TRUST,title:'Synthetic '+plate,content:'License plate: '+plate+' Encar ID: '+id}]:[];
 if(mode==='related_only')return first?[{url:TRUST,content:plate,raw_content:'# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\n\\n## Related vehicles\\n\\nEncar ID: '+id}]:[];
 if(mode==='photo_one')return first?[entry(TRUST,plate,id,'photo')]:[];
 if(mode==='photo_same_domain')return first?[entry(TRUST,plate,id,'photo'),entry('https://encar.spb.ru/auto/76543211/',plate,id,'photo')]:[];
 if(mode==='photo_agree')return [entry(first?TRUST:ALOKAR,plate,id,'photo')];
 if(mode==='conflict')return [entry(first?TRUST:ALOKAR,plate,first?ID:SECOND_ID)];
 if(mode==='photo_conflict')return [entry(first?TRUST:ALOKAR,plate,first?ID:SECOND_ID,'photo')];
 if(mode==='extract_found'||mode==='extract_unknown'||mode==='extract_unobserved'||mode==='extract_error'||mode==='extract_invalid')return first?[{url:TRUST,content:plate,raw_content:''}]:[];
 if(mode==='extract_images_agree')return [{url:first?TRUST:ALOKAR,content:plate,raw_content:''}];
 if(['extract_gallery_mixed','extract_two_galleries','extract_crop_duplicates','extract_crop_only'].includes(mode))return first?[]:[ALOKAR,MAKINA].map(url=>({url,content:plate,raw_content:''}));
 if(mode==='extract_bound')return Array.from({length:8},(_,n)=>({url:first?'https://encar.spb.ru/auto/'+(76543210+n)+'/':'https://alokar-cars.com/apicars/car/'+(76543210+n)+'/',content:plate,raw_content:''}));
 if(mode==='trust_lot')return first?[entry(TRUST,plate,id,'lot')]:[];
 if(mode==='alokar_label')return first?[]:[entry(ALOKAR,plate,id,'label')];
 if(mode==='makina_link')return first?[]:[entry(MAKINA,plate,id)];
 if(mode==='senat_link')return first?[entry(SENAT,plate,id)]:[];
 if(mode==='auto_link')return first?[entry(AUTO,plate,id)]:[];
 if(mode.startsWith('proxy_')){
  if(!first)return [];
  let url=AUTO,content='Номер автомобиля.'+plate,raw_content='# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\nEngine: 2.0 gasoline',images=[wrapped(id,1),wrapped(id,2)];
  if(mode==='proxy_standard')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view)+'?fixture=~~~~',false)+'.webp');
  if(mode==='proxy_indexed')raw_content='# Synthetic vehicle\\n\\nEngine: 2.0 gasoline';
  if(mode==='proxy_direct_mixed')images=[wrapped(id,1),photo(id,2)];
  if(mode==='proxy_duplicate_view')images=[wrapped(id,1),photo(id,1),wrapped(id,1)+'?crop=large'];
  if(mode==='proxy_padded')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+btoa(photo(id,view))+'=.webp');
  if(mode==='proxy_foreign_inner')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view).replace('ci.encar.com','ci.encar.com.evil.invalid'))+'.webp');
  if(mode==='proxy_escaped')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/%'+encoded(photo(id,view)).charCodeAt(0).toString(16)+encoded(photo(id,view)).slice(1)+'.webp');
  if(mode==='proxy_credentials')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view).replace('https://','https://user@'))+'.webp');
  if(mode==='proxy_port')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view).replace('ci.encar.com','ci.encar.com:443'))+'.webp');
  if(mode==='proxy_other_source')url=ALOKAR;
  if(mode==='proxy_foreign_outer')images=[1,2].map(view=>wrapped(id,view).replace('autopotok.kg','foreign.invalid'));
  if(mode==='proxy_wrong_size')images=[1,2].map(view=>wrapped(id,view).replace('/960/','/480/'));
  if(mode==='proxy_control')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view)+'\\n')+'.webp');
  if(mode==='proxy_inner_escape')images=[1,2].map(view=>'https://autopotok.kg/api/img/960/'+encoded(photo(id,view).replace('_','%5F'))+'.webp');
  if(mode==='proxy_recommend_mixed')images=[1,2,3].map(view=>wrapped(id,view)).concat(Array.from({length:4},(_,n)=>wrapped(String(Number(SECOND_ID)+n),1)));
  if(mode==='proxy_two_galleries')images=[wrapped(id,1),wrapped(id,2),wrapped(SECOND_ID,1),wrapped(SECOND_ID,2)];
  if(mode==='proxy_raw_conflict')raw_content='# Synthetic vehicle\\n\\nLicense plate: 34나5678';
  return [{url,title:'Synthetic vehicle',content,raw_content,images}];
 }
 if(['observation_no_identity','candidate_second_id','candidate_path_only','candidate_wrong_plate','candidate_multiple_plates','candidate_wrong_indexed','candidate_multiple_indexed','candidate_one_photo'].includes(mode)){
  const candidateId=mode==='candidate_second_id'?SECOND_ID:id;
  return first?[{url:'https://autopotok.kg/catalog/korea/'+candidateId,title:'Synthetic vehicle',content:mode==='candidate_wrong_indexed'?'34나5678':mode==='candidate_multiple_indexed'?PLATE+' 34나5678':'',raw_content:'# Synthetic vehicle\\n\\nОбъявление с корейской площадки Encar. Engine: 2.0 gasoline.'+(mode==='candidate_wrong_plate'?'\\nНомер автомобиля: 34나5678':mode==='candidate_multiple_plates'?'\\nНомер автомобиля: '+PLATE+'\\nOther: 34나5678':''),images:mode==='candidate_path_only'?[]:(mode==='candidate_one_photo'?[1]:[1,2,3,4]).map(view=>photo(candidateId,view))}]:[];
 }
 if(mode==='candidate_explicit')return first?[{url:TRUST,title:'Synthetic vehicle',content:'',raw_content:'# Synthetic vehicle\\n\\nEncar ID: '+SECOND_ID}]:[];
 if(['extract_blank_content','extract_whitespace_content','extract_nonblank_other_content','extract_blank_raw_conflict'].includes(mode))return first?[{url:'https://autopotok.kg/catalog/korea/'+id,title:'Synthetic vehicle',content:plate+'. Даты объявления: fixture.',raw_content:mode==='extract_blank_raw_conflict'?'# Synthetic vehicle\\nНомер автомобиля: 34나5678':'',images:[]}]:[];
 if(mode==='observation_extreme')return Array.from({length:8},(_,n)=>({url:first?'https://encar.spb.ru/auto/'+(76543210+n)+'/':'https://alokar-cars.com/apicars/car/'+(76543210+n)+'/',title:'Synthetic vehicle',content:'Indexed '+plate,raw_content:'# Synthetic vehicle\\nEngine: 2.0 gasoline'}));
 if(mode.startsWith('auto_publisher')){
  if(!first)return [];
  const claim='Объявление с корейской площадки Encar. Synthetic vehicle specifications.',publishedId=mode==='auto_publisher_mix_conflict'?SECOND_ID:id;
  let url='https://autopotok.kg/catalog/korea/'+publishedId,content=plate+'. Даты объявления: synthetic fixture.',raw_content=('# Synthetic vehicle\\n\\n'+claim+'\\n\\n'+'Synthetic engine and vehicle specifications. '.repeat(30)).slice(0,768),images=[];
  if(mode==='auto_publisher_label')content='Номер автомобиля.'+plate;
  if(mode==='auto_publisher_emphasis'){content='**Номер автомобиля: '+plate+'**. Даты объявления: fixture.';raw_content='# Synthetic vehicle\\n\\n**Объявление с корейской площадки Encar**.';}
  if(mode==='auto_publisher_emphasis_invalid')content='**'+plate+'. Даты объявления: fixture.';
  if(mode==='auto_publisher_own_line')content='Vehicle metadata\\n'+plate+'\\nДаты объявления: synthetic fixture.';
  if(mode==='auto_publisher_raw_plate')raw_content+='\\nНомер автомобиля: '+plate;
  if(mode==='auto_publisher_missing_claim')raw_content='# Synthetic vehicle\\n\\nEngine: 2.0 gasoline';
  if(mode==='auto_publisher_navigation')raw_content='# Synthetic vehicle\\n\\n[Encar](https://www.encar.com/)\\n\\nEngine: 2.0 gasoline';
  if(mode==='auto_publisher_kcar')raw_content='# Synthetic vehicle\\n\\nОбъявление с корейской площадки Kcar.';
  if(mode==='auto_publisher_hidden')raw_content='# Synthetic vehicle\\n\\n<div hidden>'+claim+'</div>';
  if(mode==='auto_publisher_code_claim'){const tick=String.fromCharCode(96);raw_content='# Synthetic vehicle\\n'+tick.repeat(3)+'text\\n'+claim+'\\n'+tick.repeat(3);}
  if(mode==='auto_publisher_url_claim')raw_content='# Synthetic vehicle\\n\\n[Metadata](https://metadata.invalid/?text='+claim+')';
  if(mode==='auto_publisher_no_raw')raw_content=undefined;
  if(mode==='auto_publisher_wrong_raw')raw_content+='\\nНомер автомобиля: 34나5678';
  if(mode==='auto_publisher_multiple_raw')raw_content+='\\nНомер автомобиля: '+plate+'\\nOther: 34나5678';
  if(mode==='auto_publisher_index_code'){const tick=String.fromCharCode(96);content=tick.repeat(3)+'text\\n'+plate+'. Даты объявления: fixture\\n'+tick.repeat(3);}
  if(mode==='auto_publisher_index_alt')content='!['+plate+'. Даты объявления: fixture](https://images.invalid/photo.jpg)';
  if(mode==='auto_publisher_index_ellipsis')content=plate.slice(0,3)+'...'+plate.slice(3)+'. Даты объявления: fixture';
  if(mode==='auto_publisher_outside_auto'){url='https://encar.spb.ru/auto/'+id+'/';raw_content+='\\nLicense plate: '+plate;}
  if(mode==='auto_publisher_explicit_conflict')raw_content+='\\nLicense plate: '+plate+'\\nEncar ID: '+SECOND_ID;
  if(mode==='auto_publisher_gallery_conflict'){raw_content+='\\nLicense plate: '+plate;images=[1,2,3].map(view=>photo(SECOND_ID,view));}
  const vehicle={url,title:'Synthetic vehicle',content,raw_content,images};
  if(mode==='auto_publisher_same_url_conflict')return [vehicle,{...vehicle,raw_content:'# Synthetic vehicle\\n\\n'+claim+'\\nНомер автомобиля: 34나5678'}];
  if(mode==='auto_publisher_mix_agree'||mode==='auto_publisher_mix_conflict')return [vehicle,...['passport','certificate'].map(type=>({url:'https://senatcars.ru/korean/documentation/'+type+'/synthetic-full-model-name-'+id,title:'Synthetic vehicle document',content:'Номер регистрации: '+plate,raw_content:'# Synthetic vehicle document\\n\\nНомер регистрации: '+plate}))];
  return [vehicle];
 }
 if(mode.startsWith('senat_doc')){
  if(!first)return [];
  const document=(type,documentId=id,leaf='synthetic-full-model-name',actualPlate=plate,host='senatcars.ru')=>({url:'https://'+host+'/korean/documentation/'+type+'/'+leaf+'-'+documentId,title:'Synthetic vehicle document',content:'Номер регистрации: '+actualPlate,raw_content:'# Synthetic vehicle document\\n\\nНомер регистрации: '+actualPlate+'\\n\\nEngine: 2.0 gasoline\\n'});
  const passport=document('passport'),certificate=document('certificate'),auto={url:AUTO,title:'Synthetic vehicle',content:'Номер автомобиля.'+plate,raw_content:'# Synthetic vehicle\\n\\nEngine: 2.0 gasoline\\n',images:[]};
  let docs=[passport,certificate];
  if(mode==='senat_doc_one')docs=[passport];
  if(mode==='senat_doc_duplicate_passport')docs=[passport,{...passport}];
  if(mode==='senat_doc_mismatched_leaf')docs=[passport,document('certificate',id,'different-full-model-name')];
  if(mode==='senat_doc_wrong_plate')docs=[passport,document('certificate',id,'synthetic-full-model-name','34나5678')];
  if(mode==='senat_doc_same_url_conflict')docs=[passport,certificate,{...passport,raw_content:'# Synthetic vehicle document\\n\\nНомер регистрации: 34나5678'}];
  if(mode==='senat_doc_other_host')docs=[document('passport',id,'synthetic-full-model-name',plate,'alokar-cars.com'),document('certificate',id,'synthetic-full-model-name',plate,'alokar-cars.com')];
  if(mode==='senat_doc_main_path')docs=[{...passport,url:'https://senatcars.ru/korean/car/synthetic-full-model-name-'+id}];
  if(mode==='senat_doc_different_ids')docs=[passport,document('certificate',SECOND_ID)];
  return [...docs,auto];
 }
 if(mode.startsWith('auto_indexed')){
  if(!first)return [];
  let content='Номер автомобиля.'+plate,raw_content=('# Synthetic vehicle\\n\\nEngine: 2.0 gasoline\\n\\nMileage: 12345 km\\n\\n'+'Synthetic engine and vehicle specifications. '.repeat(30)).slice(0,771),images=[1,2,3,4].map(view=>photo(id,view));
  if(mode==='auto_indexed_no_raw')raw_content=undefined;
  if(mode==='auto_indexed_wrong_raw')raw_content='# Synthetic vehicle\\n\\nLicense plate: 34나5678';
  if(mode==='auto_indexed_multi_raw')raw_content='# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\n\\nOther: 34나5678';
  if(mode==='auto_indexed_ellipsis')content='Номер автомобиля.'+plate.slice(0,3)+'...'+plate.slice(3);
  if(mode==='auto_indexed_alt')content='![Номер автомобиля.'+plate+'](https://images.invalid/photo.jpg)';
  if(mode==='auto_indexed_code'){const tick=String.fromCharCode(96);content=tick.repeat(3)+'text\\nНомер автомобиля.'+plate+'\\n'+tick.repeat(3);}
  if(mode==='auto_indexed_single_photo')images=[photo(id,1)];
  if(mode==='auto_indexed_crop_one')images=[photo(id,1)+'?crop=small',photo(id,1)+'?crop=large',photo(id,1)+'?cw=1160'];
  return [{url:AUTO,title:'Synthetic vehicle',content,raw_content,images}];
 }
 if(mode==='global_images_only')return first?[entry(AUTO,plate,id,'none')]:[];
 if(mode==='single_source_gallery')return first?[{...entry(AUTO,plate,id,'none'),images:[1,2,3].map(view=>photo(id,view))}]:[];
 if(mode==='foreign_sold')return first?[{...entry(TRUST,plate,id),raw_content:raw(plate,id)+'Status: SOLD\\n'}]:[];
 return first?[entry(TRUST,plate,id)]:[];
}
function recordsForHost(host){
 const number=HOSTS.indexOf(host);
 if(mode==='excluded_strong_next')return host===HOSTS[0]?[entry(TRUST)]:host===HOSTS[3]?[entry(ALOKAR,PLATE,SECOND_ID)]:[];
 if(mode.startsWith('official_')){
  if(['official_partial','official_vin'].includes(mode))return [];
  if(mode==='official_alias_chain_excluded'&&host==='senatcars.ru')return ['https://senatcars.ru/vehicles/synthetic?item='+SECOND_ID,'https://senatcars.ru/vehicles/synthetic?item='+SECOND_ID.split('').map(digit=>'%'+digit.charCodeAt(0).toString(16)).join('')+'&opaque=%FF'].map(url=>({url,title:'Synthetic discovery'}));
  if(mode==='official_excluded_budget')return (host==='tlv-auto-korea.kg'?[ID,'43222222','43333333']:host==='vostokdrive.by'?[SECOND_ID]:[]).map(id=>({url:host==='tlv-auto-korea.kg'?'https://tlv-auto-korea.kg/catalog/'+id:'https://vostokdrive.by/car/'+id,title:'Synthetic discovery',raw_content:'# Synthetic discovery\\n\\nLicense plate: '+PLATE,images:[photo(id,1),photo(id,3)]}));
  if(host!=='tlv-auto-korea.kg')return [];
  const ids=mode==='official_triple_alias'?['61000001','61000002','61000003']:[mode.startsWith('official_alias')?SECOND_ID:ID];
  return ids.map(id=>({url:'https://tlv-auto-korea.kg/catalog/'+id,title:'Synthetic discovery',raw_content:'# Synthetic discovery\\n\\nLicense plate: '+PLATE,images:[photo(id,1),photo(id,3)]}));
 }
 if(number<0||number>=5)return [];
 if(SOURCE_LINK_CASES[mode])return number===(mode==='senat_source_wrong_batch'?0:1)?SOURCE_LINK_CASES[mode].map(url=>({url,title:'PRIVATE_SEARCH_TITLE',content:'PRIVATE_SEARCH_CONTENT',raw_content:'PRIVATE_SEARCH_BODY'})):[];
 if(mode==='partial_empty_http')return [];
 if(mode==='partial_conflict_http')return number===0?[entry(TRUST)]:number===3?[entry(ALOKAR,PLATE,SECOND_ID)]:[];
 if(['partial_noid_http','partial_noid_auth','partial_noid_rate'].includes(mode))return number===0?[entry(TRUST,PLATE,ID,'none')]:[];
 const sourceURL=n=>number===0?'https://encar.spb.ru/auto/'+(76543210+n)+'/':number===1?'https://senatcars.ru/korean/car/synthetic-vehicle-'+(76543210+n):number===2?'https://autopotok.kg/catalog/korea/'+(76543210+n):number===3?'https://alokar-cars.com/apicars/car/'+(76543210+n)+'/':'https://makinakorea.com/al/makina/synthetic-vehicle-'+(76543210+n);
 if(mode==='extract_bound'||mode==='observation_extreme'||mode==='senat_report_budget')return Array.from({length:3},(_,n)=>({url:sourceURL(n)+(mode==='senat_report_budget'&&number===1?'?utm_source='+'x'.repeat(1900):''),title:'Synthetic vehicle',content:'Indexed '+PLATE,raw_content:mode==='extract_bound'?'':'# Synthetic vehicle\\nEngine: 2.0 gasoline'}));
 if(mode==='search_too_many')return host===HOSTS[0]?Array.from({length:4},(_,n)=>entry(sourceURL(n))):[];
 if(mode==='search_source_mismatch')return host===HOSTS[0]?[entry(ALOKAR)]:[];
 if(mode==='candidate_bound')return Array.from({length:3},(_,n)=>({url:sourceURL(n),title:'Synthetic vehicle',content:'',raw_content:'# Synthetic vehicle\\n\\nEncar ID: '+String(Number(ID)+number*3+n)}));
 const legacy=[...records(0),...records(1)];
 if(['unknown_domain','blocked_domain','bad_url'].includes(mode))return host===HOSTS[0]?legacy:[];
 return legacy.filter(value=>new URL(value.url).hostname.replace(/^www\\./,'')===host);
}
const allRecords=()=>HOSTS.flatMap(host=>recordsForHost(host));
export default{async fetch(request){
 const url=new URL(request.url);
 if(url.hostname==='fixture.internal'){if(url.pathname==='/reset'){mode=url.searchParams.get('mode')||'found';reset();}return Response.json(stats);}
 if(url.origin==='https://native-id-auth.supabase.co'){
  if(url.pathname==='/rest/v1/rpc/snote_service_event'){
   if(request.method!=='POST'||request.headers.get('Authorization')!=='Bearer ${SERVICE_KEY}'||request.headers.get('apikey')!=='${SERVICE_KEY}')throw Error('Telemetry uses only its server credential');
   const event=(await request.json()).p_event,allowed=['userId','requestId','service','startedAt','elapsedMs','ok','httpStatus','stage','adId','requestBytes','responseBytes','endpoint','method'];
   if(!event||Object.keys(event).some(key=>!allowed.includes(key))||!['http','encar'].includes(event.service)||JSON.stringify(event).includes(PLATE)||JSON.stringify(event).includes('PRIVATE'))throw Error('Only bounded telemetry metadata may be persisted');
   if(event.service==='http'&&(event.userId!==null||event.adId!==null||event.endpoint!=='/api/encar-id'||!['GET','POST','PUT'].includes(event.method)||!Number.isSafeInteger(event.responseBytes)||event.responseBytes<1))throw Error('HTTP response stream must be measured without inspecting its payload');
   stats.events.push(event);return mode==='telemetry_offline'?Response.json({error:'PRIVATE_TELEMETRY'},{status:503}):Response.json({ok:true});
  }
  if(request.method!=='GET'||request.headers.get('Authorization')!=='Bearer ${JWT}'||request.headers.get('apikey')!=='synthetic-public-key')throw Error('Read-only requesting-account Auth contract');
  if(url.pathname==='/auth/v1/user'){stats.auth++;return mode==='auth_error'?Response.json({error:'PRIVATE_AUTH'},{status:503}):Response.json(mode==='anonymous'?{id:'${USER}',is_anonymous:true}:{id:'${USER}'});}
  if(url.pathname==='/rest/v1/zc_members'){stats.members++;if(url.searchParams.get('user_id')!=='eq.${USER}'||url.searchParams.get('active')!=='eq.true'||url.searchParams.get('limit')!=='1')throw Error('Active requesting-user membership contract');return Response.json(mode==='denied'?[]:[{user_id:'${USER}',company_id:'${COMPANY}',role:'dealer',active:true}]);}
 }
 if(url.origin==='https://api.tavily.com'){
  if(request.method!=='POST'||request.headers.get('Authorization')!=='Bearer ${SEARCH_KEY}'||request.headers.get('Content-Type')!=='application/json'||request.headers.get('Accept')!=='application/json'||request.headers.has('apikey')||request.headers.has('Cookie'))throw Error('Fixed server-side Tavily transport without account credentials');
  if(stats.auth<1||stats.members<1)throw Error('Fresh authorization precedes search/extraction');
  const body=await request.json(),plate=mode==='second_plate'||mode==='senat_doc_second_plate'||mode==='auto_publisher_second_plate'?SECOND_PLATE:PLATE;
  if(url.pathname==='/search'){
   const group=INITIAL_HOSTS.findIndex(host=>JSON.stringify([host])===JSON.stringify(body.include_domains)),global=JSON.stringify(body.include_domains)===JSON.stringify([...HOSTS,...TRUST_ALIASES]);
   if((group<0&&!global)||group>=0&&body.query!=='"'+plate+'" site:'+HOSTS[group]||global&&!['"'+plate+'" Encar','"'+(mode==='official_vin'?VIN:plate.replace(/([0-9])([가-힣])([0-9])/,'$1 $2 $3'))+'" Encar'].includes(body.query)||body.exact_match!==true||body.search_depth!=='advanced'||body.max_results!==3||body.chunks_per_source!==3||body.include_domains_mode!=='restrict'||body.auto_parameters!==false||body.include_answer!==false||body.include_raw_content!=='markdown'||body.include_images!==true)throw Error('Seven advanced initial publisher searches and two registry-restricted fallback searches only');
   if(group>=0&&stats.searches.some(value=>value.group===group)||global&&stats.searches.some(value=>value.body.query===body.query))throw Error('Search query must not repeat');stats.searches.push({group,body});if(stats.searches.length>9||global&&stats.searches.filter(value=>value.group>=0).length!==7)throw Error('At most seven initial plus two fallback searches');
   if(group===4&&['partial_found_http','partial_conflict_http','partial_noid_http','partial_empty_http'].includes(mode))return Response.json({detail:'PRIVATE_PARTIAL'},{status:503});
   if(group===4&&mode==='partial_found_invalid')return Response.json({results:{private:'PRIVATE_PARTIAL'}});
   if(group===4&&['partial_found_auth','partial_noid_auth'].includes(mode))return Response.json({detail:'PRIVATE_PARTIAL'},{status:401});
   if(group===4&&mode==='partial_noid_rate')return Response.json({detail:'PRIVATE_PARTIAL'},{status:429});
   if(mode==='search_auth')return Response.json({detail:'PRIVATE_SEARCH'},{status:401});
   if(mode==='search_rate')return Response.json({detail:'PRIVATE_QUOTA'},{status:429});
   if(mode==='search_error')return Response.json({detail:'PRIVATE_SEARCH'},{status:503});
   if(mode==='search_redirect')return new Response(null,{status:302,headers:{Location:'https://foreign.invalid/private'}});
   if(mode==='search_invalid')return Response.json({results:{private:'PRIVATE_SEARCH'}});
   if(mode==='search_oversize')return new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'2097153'}});
   if(mode==='partial_conflict_http'&&group===3)await new Promise(resolve=>setTimeout(resolve,30));
   if(mode==='concurrent')await new Promise(resolve=>setTimeout(resolve,100));
   if(mode==='parallel_search'){for(let attempt=0;attempt<20&&stats.searches.length<7;attempt++)await new Promise(resolve=>setTimeout(resolve,10));if(stats.searches.length!==7)throw Error('All seven publisher searches must start before any finishes');}
   const fallback=global&&['official_partial','official_excluded_fallback','official_alias_chain_excluded'].includes(mode)&&body.query==='"'+PLATE+'" Encar'||global&&mode==='official_vin'&&body.query==='"'+VIN+'" Encar',fallbackId=mode==='official_alias_chain_excluded'?'43999999':mode==='official_excluded_fallback'?SECOND_ID:ID;
   return Response.json({results:global?(fallback?[{url:'https://umex.uz/korean-vehicles/'+fallbackId,title:'Synthetic public discovery'}]:[]):recordsForHost(HOSTS[group]),...(mode==='global_images_only'?{images:[1,2,3].map(view=>photo(ID,view))}:{})});
  }
  if(url.pathname==='/extract'){
   const urls=body.urls;stats.extracts.push(body);if(!Array.isArray(urls)||!urls.length||new Set(urls).size!==urls.length||body.extract_depth!=='advanced'||body.format!=='markdown'||!Number.isInteger(body.timeout)||body.timeout<1)throw Error('Only bounded advanced extraction batches');
   const official=urls.every(value=>new RegExp('^https://fem[.]encar[.]com/cars/detail/[1-9][0-9]{5,11}$').test(value));
   if(official){if(urls.length>3||body.include_images!==false||body.timeout>7||stats.extracts.filter(value=>!value.include_images).length>(mode==='official_alias_chain_excluded'?3:2))throw Error('Only bounded observed official candidates and canonical alias checks');return Response.json({results:mode.startsWith('official_')||mode==='excluded_strong_next'?urls.map(url=>{const requested=url.split('/').pop(),id=mode==='official_triple_alias'&&['61000001','61000002','61000003'].includes(requested)?String(Number(requested)+100):mode==='official_alias_chain_excluded'&&requested===SECOND_ID?'43222222':mode==='official_alias_chain_excluded'&&requested==='43222222'?ID:mode.startsWith('official_alias')&&requested===SECOND_ID?ID:requested,actualPlate=mode==='official_alias_wrong'&&requested===ID?'34나5678':PLATE;return{url,raw_content:'# Synthetic official listing\\n\\n* 등록번호 '+id+'\\n\\n**차량번호**: '+actualPlate+'\\nPRIVATE_OFFICIAL_BODY'};}):[],failed_results:[]});}
   if(urls.length>5||body.include_images!==true||body.timeout>8||stats.extracts.filter(value=>value.include_images).length>1)throw Error('Only one observed foreign-page extraction batch within its reserved budget');
   if(['official_partial','official_vin','official_excluded_fallback','official_alias_chain_excluded'].includes(mode)){
    if(urls.length!==1||urls[0]!=='https://umex.uz/korean-vehicles/'+(mode==='official_alias_chain_excluded'?'43999999':mode==='official_excluded_fallback'?SECOND_ID:ID))throw Error('Foreign extraction only reads the observed discovery URL');
    return mode==='official_partial'?Response.json({error:'PRIVATE_FOREIGN_UNAVAILABLE'},{status:503}):Response.json({results:[],failed_results:[]});
   }
   const observed=new Set(allRecords().map(value=>mode==='senat_report_budget'?value.url.split('?')[0]:value.url));if(urls.some(value=>!observed.has(value)||!HOSTS.includes(new URL(value).hostname)))throw Error('Extract only observed selected-source URLs');
   if(mode==='extract_error')return Response.json({error:'PRIVATE_EXTRACT'},{status:503});
   if(mode==='extract_invalid')return Response.json({results:{private:'PRIVATE_EXTRACT'}});
   if(mode==='extract_found')return Response.json({results:[entry(urls[0])],failed_results:[]});
   if(['extract_blank_content','extract_whitespace_content','extract_nonblank_other_content','extract_blank_raw_conflict'].includes(mode))return Response.json({results:[{url:urls[0],raw_content:'# Synthetic vehicle\\n\\nОбъявление с корейской площадки Encar. Engine: 2.0 gasoline.',content:mode==='extract_nonblank_other_content'?'34나5678. Даты объявления: fixture.':mode==='extract_whitespace_content'?' \\n ':''}],failed_results:[]});
   if(mode==='observation_extreme'||mode==='senat_report_budget')return Response.json({results:urls.map((value,n)=>({url:value,raw_content:'# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\nEncar ID: '+String(Number(ID)+n)+(n===0?'\\nEncar ID: '+String(Number(ID)+5):'')})),failed_results:[]});
   if(mode==='extract_images_agree')return Response.json({results:urls.map(value=>({url:value,raw_content:'# Synthetic vehicle\\n\\nLicense plate: '+plate,images:['https://ci.encar.com/carpicture05/pic4312/'+ID+'_001.jpg']})),failed_results:[]});
   if(['extract_gallery_mixed','extract_two_galleries','extract_crop_duplicates','extract_crop_only'].includes(mode))return Response.json({results:urls.map(value=>{
    const target=[1,2,3].map(view=>photo(ID,view)),thumbs=Array.from({length:4},(_,n)=>photo(String(Number(SECOND_ID)+n),1));
    const images=mode==='extract_two_galleries'?[photo(ID,1),photo(ID,2),photo(SECOND_ID,1),photo(SECOND_ID,2)]:mode==='extract_crop_only'||mode==='extract_crop_duplicates'&&value===MAKINA?[photo(ID,1)+'?crop=small',photo(ID,1)+'?crop=large',photo(ID,1)+'?cw=1160',...thumbs]:mode==='extract_crop_duplicates'?target:[...target,...thumbs];
    return {url:value,raw_content:'# Synthetic vehicle\\n\\nLicense plate: '+plate,images};
   }),failed_results:[]});
   if(mode==='extract_unknown')return Response.json({results:[entry('https://foreign.invalid/car/76543210')],failed_results:[]});
   if(mode==='extract_unobserved')return Response.json({results:[entry('https://encar.spb.ru/auto/99999999')],failed_results:[]});
   return Response.json({results:urls.map(value=>allRecords().find(record=>record.url===value)),failed_results:[]});
  }
 }
 if(url.origin==='https://api.cloudflare.com')stats.browserCalls++;
 if(['api.encar.com','fem.encar.com','www.encar.com','m.encar.com','encar.com','ci.encar.com'].includes(url.hostname))stats.nativeCalls++;
 stats.unexpected.push({origin:url.origin,path:url.pathname,method:request.method});return new Response('Unexpected outbound',{status:502});
}};`;
async function loadScript(filename){let script=fs.readFileSync(filename,'utf8');if(script.startsWith('--')){const boundary=script.split('\r\n')[0].slice(2),form=await new Response(script,{headers:{'Content-Type':'multipart/form-data; boundary='+boundary}}).formData(),metadata=JSON.parse(form.get('metadata'));script=await form.get(metadata.main_module).text();}return script;}
(async()=>{
 const {OVERSEAS_PUBLISHERS,OVERSEAS_LOOKUP_LIMITS}=await import('../functions/_shared/encar-id-overseas.mjs'),publisherIds=OVERSEAS_PUBLISHERS.map(row=>row.id),initialIds=publisherIds.slice(0,7);
 assert.deepEqual(OVERSEAS_LOOKUP_LIMITS,{searchRequests:9,searchResults:27,pages:27,observations:32,sourceResults:9,foreignExtracts:5,nativeCandidates:3});
 const script=await loadScript(process.argv[2]);assert(script.includes('api.tavily.com'));assert(script.includes('alokar-cars.com'));
 let outbound=0;const options={workers:[
  ...[['api',ENV],['no-search-key-api',AUTH_ENV],['legacy-browser-api',{...ENV,CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_BROWSER_TOKEN:'synthetic-browser-token'}]].map(([name,bindings])=>({name,modulesRoot:'/native-overseas-api',modules:[{type:'ESModule',path:'/native-overseas-api/'+name+'.mjs',contents:script}],compatibilityDate:'2026-10-01',bindings,serviceBindings:{ASSETS:()=>new WorkerResponse('synthetic-static')},outboundService:'id-fixture'})),
  {name:'id-fixture',modulesRoot:'/native-overseas-api',modules:[{type:'ESModule',path:'/native-overseas-api/fixture.mjs',contents:fixture(OVERSEAS_PUBLISHERS)}],compatibilityDate:'2026-10-01'}
 ],cf:false,outboundService:()=>{outbound++;return new WorkerResponse('Real outbound prohibited',{status:502});}};
 const runtime=new Miniflare(typeof convertV4MiniflareOptions==='function'?{...convertV4MiniflareOptions(options),telemetry:{enabled:false}}:options),reports=[];
 try{
  const upstream=await runtime.getWorker('id-fixture'),noKey=await runtime.getWorker('no-search-key-api'),legacyBrowser=await runtime.getWorker('legacy-browser-api');
  const requestOptions=(plate=PLATE,extra={})=>({method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT},body:JSON.stringify({plate,...extra})});
  const call=(plate=PLATE,extra={})=>runtime.dispatchFetch(ORIGIN+'/api/encar-id',requestOptions(plate,extra));
  const stubOptions=()=>{const init=requestOptions();delete init.headers.Origin;return init;};
  const state=async()=>{const s=await(await upstream.fetch('https://fixture.internal/stats')).json();assert.deepEqual(s.unexpected,[],'Only selected-source Tavily and Auth/metadata RPC may be contacted');assert.equal(s.browserCalls+s.nativeCalls,0);return s;};
  const settled=async(minimum=2)=>{let s;for(let n=0;n<100;n++){s=await state();if(s.events.length>=minimum)return s;await new Promise(resolve=>setTimeout(resolve,10));}assert(s.events.length>=minimum,'Expected telemetry metadata must reach the fixture');return s;};
  const reset=mode=>upstream.fetch('https://fixture.internal/reset?mode='+mode);
  const reportSafety=report=>{
   assert(report&&typeof report==='object');const {sourceLinks,...metadata}=report;const text=JSON.stringify(metadata);for(const value of[PLATE,SECOND_PLATE,'PRIVATE','https://','http://',SEARCH_KEY,SERVICE_KEY,JWT])assert(!text.includes(value),'Report leaked '+value);
   assert(Array.isArray(report.checks)&&report.checks.length<=6);assert(report.counts.candidateIds<=6);assert(report.counts.verifiedIds<=report.counts.nativeRequests);if(report.code!=='FOUND')assert(!('id'in report));
   if(sourceLinks!==undefined){
    assert(Array.isArray(sourceLinks)&&sourceLinks.length<=3&&sourceLinks.length<=report.counts.searchResults);const seen=new Set();
    for(const row of sourceLinks){assert.deepEqual(Object.keys(row).sort(),['source','url']);assert.equal(row.source,'senat');assert.equal(typeof row.url,'string');assert(row.url.length<=2048);assert(!seen.has(row.url));seen.add(row.url);const parsed=new URL(row.url);assert(['https:','http:'].includes(parsed.protocol));assert(['senatcars.ru','www.senatcars.ru'].includes(parsed.hostname));assert.equal(parsed.username+parsed.password+parsed.port,'');for(const value of ['PRIVATE',SEARCH_KEY,SERVICE_KEY,JWT])assert(!row.url.includes(value),'Source URL leaked '+value);}
   }
   if(report.candidates!==undefined){
    assert(Array.isArray(report.candidates)&&report.candidates.length<=6);const seen=new Set();
    for(const row of report.candidates){assert.deepEqual(Object.keys(row).sort(),['id','source']);assert(typeof row.id==='string'&&/^[1-9][0-9]{5,11}$/.test(row.id));assert(publisherIds.includes(row.source));assert(!seen.has(row.id));seen.add(row.id);}
   }
   if(report.searches!==undefined){
    assert(Array.isArray(report.searches)&&report.searches.length<=publisherIds.length);const seen=new Set();
    for(const row of report.searches){assert.deepEqual(Object.keys(row).sort(),['source','outcome','results','elapsedMs',...(row.upstreamStatus!==undefined?['upstreamStatus']:[])].sort());assert(publisherIds.includes(row.source));assert(!seen.has(row.source));seen.add(row.source);assert(['complete','timeout','network_error','http_error','invalid_response','aborted'].includes(row.outcome));assert(Number.isSafeInteger(row.results)&&row.results>=0&&row.results<=9);if(row.outcome!=='complete')assert.equal(row.results,0);assert(Number.isSafeInteger(row.elapsedMs)&&row.elapsedMs>=0&&row.elapsedMs<=45000);if(row.upstreamStatus!==undefined){assert(Number.isSafeInteger(row.upstreamStatus)&&row.upstreamStatus>=100&&row.upstreamStatus<=599);if(row.outcome==='complete')assert(row.upstreamStatus>=200&&row.upstreamStatus<=299);}}
   }
   if(report.observations!==undefined){
    assert(Array.isArray(report.observations)&&report.observations.length<=32);
    const bools=['indexedFieldMatched','indexedStandaloneMatched','rawContentPresent','indexedContentPresent','publisherIdHint','imageArrayPresent','ciImagesPresent','multiViewPresent'],fixed=['source','pageIndex','phase','rawPlate','indexedPlate','origin','reason',...bools],reasons=['no_body','raw_plate_conflict','indexed_plate_missing','indexed_field_unmatched','origin_missing','origin_conflict','gallery_missing','id_missing','matched','page_conflict'];
    for(const row of report.observations){assert.deepEqual(Object.keys(row).sort(),[...fixed,...(row.urlId!==undefined?['urlId']:[])].sort());assert(publisherIds.includes(row.source));assert(Number.isInteger(row.pageIndex)&&row.pageIndex>=0&&row.pageIndex<27);assert(['search','extract'].includes(row.phase));assert(['missing','target','other','multiple'].includes(row.rawPlate));assert(['missing','target','other','multiple'].includes(row.indexedPlate));assert(['encar','other','missing','conflicting'].includes(row.origin));assert(reasons.includes(row.reason));for(const name of bools)assert.equal(typeof row[name],'boolean');if(row.urlId!==undefined){assert(publisherIds.includes(row.source));assert(/^[1-9][0-9]{5,11}$/.test(row.urlId));}}
   }
  };
  const safe=(response,body)=>{assert.match(response.headers.get('Content-Type')||'',/^application\/json/);assert.match(response.headers.get('Cache-Control')||'',/no-store/);assert.equal(response.headers.get('X-Snote-Release'),'2.309');const text=JSON.stringify(body);for(const value of['PRIVATE',SEARCH_KEY,SERVICE_KEY,JWT,USER,COMPANY,'sourceUrl','priceWon'])assert(!text.includes(value),'Response leaked '+value);if(body.report)reportSafety(body.report);if(body.status==='error'||body.status==='diagnostic')assert(Buffer.byteLength(text)<=16384,'An error or diagnostic including its optional report remains bounded');};
  await reset('found');for(const [worker,configured]of [[null,true],[noKey,false],[legacyBrowser,true]]){const response=worker?await worker.fetch(ORIGIN+'/api/encar-id'):await runtime.dispatchFetch(ORIGIN+'/api/encar-id');assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,configured,provider:'overseas',release:'2.309'});}let s=await settled(3);assert.equal(s.auth+s.members+s.searches.length+s.extracts.length,0);reports.push({mode:'configuration-only',providerCalls:0,telemetry:s.events.length});
  for(const [kind,status]of [['foreign-origin',403],['extra-url',400],['missing-auth',401],['invalid-plate',400],['bad-json',400],['wrong-media',415],['oversize-body',413],['unsupported-method',405]]){
   await reset('found');const init=requestOptions();if(kind==='foreign-origin')init.headers.Origin='https://foreign.invalid';if(kind==='extra-url')init.body=JSON.stringify({plate:PLATE,url:'https://foreign.invalid'});if(kind==='missing-auth')delete init.headers.Authorization;if(kind==='invalid-plate')init.body=JSON.stringify({plate:'invalid'});if(kind==='bad-json')init.body='{broken';if(kind==='wrong-media')init.headers['Content-Type']='text/plain';if(kind==='oversize-body')init.body=JSON.stringify({plate:'가'.repeat(700)});if(kind==='unsupported-method')init.method='PUT';
   const response=await runtime.dispatchFetch(ORIGIN+'/api/encar-id',init);assert.equal(response.status,status,kind);assert(!('report'in await response.json()),'Unauthorized or invalid requests cannot expose provider reports');s=await settled(1);assert.equal(s.auth+s.members+s.searches.length+s.extracts.length,0,kind);reports.push({mode:kind,status});
  }
  for(const mode of ['found','partial_found_http','partial_found_invalid','partial_found_auth','parallel_search','second_plate','trust_lot','alokar_label','makina_link','senat_link','auto_link','photo_agree','single_source_gallery','auto_indexed','senat_doc_pair','senat_doc_second_plate','auto_publisher_bare','auto_publisher_label','auto_publisher_emphasis','auto_publisher_own_line','auto_publisher_raw_plate','auto_publisher_second_plate','auto_publisher_mix_agree','extract_blank_content','extract_whitespace_content','extract_found','extract_images_agree','extract_gallery_mixed','extract_crop_duplicates','foreign_sold','telemetry_offline','proxy_multi','proxy_standard','proxy_indexed','proxy_direct_mixed','proxy_recommend_mixed']){
   await reset(mode);const second=mode==='second_plate'||mode==='senat_doc_second_plate'||mode==='auto_publisher_second_plate',plate=second?SECOND_PLATE:PLATE,response=await call(plate),body=await response.json();safe(response,body);s=await settled();assert.equal(response.status,200,JSON.stringify({mode,body}));assert.deepEqual(body,{ok:true,status:'found',plate,id:second?SECOND_ID:ID,provider:'overseas'});assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(s.searches.length,7);assert(s.extracts.length<=3);assert(s.events.some(event=>event.service==='http'&&event.httpStatus===200&&event.responseBytes===Buffer.byteLength(JSON.stringify(body))));assert(s.events.some(event=>event.service==='encar'&&event.adId===body.id));if(['extract_found','extract_blank_content','extract_whitespace_content'].includes(mode))assert.equal(s.extracts.length,1);if(mode==='senat_doc_pair'||mode==='senat_doc_second_plate'||mode.startsWith('auto_publisher'))assert.equal(s.extracts.length,0,'Complete publisher/document proof needs no extra extraction');reports.push({mode,status:200,searches:7,extracts:s.extracts.length,telemetry:s.events.length});
  }
  const errors=[...['search_auth','search_rate','search_error','search_redirect','search_invalid','search_oversize'].map(mode=>[mode,mode==='search_rate'?429:502,mode==='search_auth'?'SEARCH_AUTH_FAILED':mode==='search_rate'?'SEARCH_RATE_LIMITED':'SEARCH_UNAVAILABLE']),...['empty','unknown_domain','blocked_domain','bad_url'].map(mode=>[mode,422,'SEARCH_NO_CANDIDATE']),...['path_only','wrong_plate','snippet_only','related_only','photo_one','photo_same_domain','extract_unknown','extract_unobserved','extract_bound','extract_crop_only','auto_indexed_no_raw','auto_indexed_wrong_raw','auto_indexed_multi_raw','auto_indexed_ellipsis','auto_indexed_alt','auto_indexed_code','auto_indexed_single_photo','auto_indexed_crop_one','global_images_only','senat_doc_one','senat_doc_duplicate_passport','senat_doc_mismatched_leaf','senat_doc_wrong_plate','senat_doc_same_url_conflict','senat_doc_other_host','senat_doc_main_path'].map(mode=>[mode,422,'ENCAR_ID_UNVERIFIED']),['conflict',409,'ENCAR_AMBIGUOUS'],['photo_conflict',409,'ENCAR_AMBIGUOUS'],['extract_two_galleries',409,'ENCAR_AMBIGUOUS'],['senat_doc_different_ids',409,'ENCAR_AMBIGUOUS'],['extract_error',502,'SEARCH_UNAVAILABLE'],['extract_invalid',502,'SEARCH_UNAVAILABLE']];
  errors.push(...['auto_publisher_missing_claim','auto_publisher_navigation','auto_publisher_kcar','auto_publisher_hidden','auto_publisher_code_claim','auto_publisher_url_claim','auto_publisher_no_raw','auto_publisher_wrong_raw','auto_publisher_multiple_raw','auto_publisher_index_code','auto_publisher_index_alt','auto_publisher_index_ellipsis','auto_publisher_outside_auto','auto_publisher_same_url_conflict'].map(mode=>[mode,422,'ENCAR_ID_UNVERIFIED']),...['auto_publisher_explicit_conflict','auto_publisher_gallery_conflict','auto_publisher_mix_conflict'].map(mode=>[mode,409,'ENCAR_AMBIGUOUS']));
  errors.push(...['observation_no_identity','candidate_second_id','candidate_path_only','candidate_wrong_plate','candidate_multiple_plates','candidate_wrong_indexed','candidate_multiple_indexed','candidate_one_photo','candidate_bound','candidate_explicit','extract_nonblank_other_content','extract_blank_raw_conflict','auto_publisher_emphasis_invalid'].map(mode=>[mode,422,'ENCAR_ID_UNVERIFIED']),['observation_extreme',409,'ENCAR_AMBIGUOUS']);
  errors.push(['partial_conflict_http',409,'ENCAR_AMBIGUOUS'],['partial_noid_http',502,'SEARCH_UNAVAILABLE'],['partial_empty_http',502,'SEARCH_UNAVAILABLE'],['partial_noid_auth',502,'SEARCH_AUTH_FAILED'],['partial_noid_rate',429,'SEARCH_RATE_LIMITED']);
  errors.push(...['proxy_duplicate_view','proxy_padded','proxy_foreign_inner','proxy_escaped','proxy_credentials','proxy_port','proxy_other_source','proxy_foreign_outer','proxy_wrong_size','proxy_control','proxy_inner_escape','proxy_raw_conflict'].map(mode=>[mode,422,'ENCAR_ID_UNVERIFIED']),['proxy_two_galleries',409,'ENCAR_AMBIGUOUS'],['search_source_mismatch',422,'SEARCH_NO_CANDIDATE'],['search_too_many',502,'SEARCH_UNAVAILABLE']);
  errors.push(['senat_report_budget',409,'ENCAR_AMBIGUOUS']);
  errors.push(...Object.keys(SOURCE_LINK_CASES).map(mode=>[mode,422,'SEARCH_NO_CANDIDATE']));
  for(const [mode,status,code]of errors){
   await reset(mode);const response=await call(),body=await response.json();safe(response,body);s=await settled();assert.equal(response.status,status,JSON.stringify({mode,body}));assert.equal(body.code,code,mode);assert.equal(body.ok,false);assert.equal(body.status,'error');assert(!('id'in body));assert.equal(s.auth,1);assert.equal(s.members,1);assert(s.searches.length<=9);assert(s.extracts.length<=3);assert(s.extracts.every(value=>value.urls.length<=5));assert(s.events.some(event=>event.service==='http'&&event.httpStatus===status&&event.responseBytes===Buffer.byteLength(JSON.stringify(body))));assert(s.events.filter(event=>event.service==='encar').every(event=>event.adId===null));if(mode==='extract_bound')assert.equal(s.extracts[0].urls.length,5);
   if(mode==='senat_report_budget'){assert(body.report);assert.equal(body.report.sourceLinks.length,3);assert.deepEqual(body.report.sourceLinks.map(row=>row.url),Array.from({length:3},(_,n)=>'https://senatcars.ru/korean/car/synthetic-vehicle-'+(76543210+n)+'?utm_source='+'x'.repeat(1900)));assert.equal(body.report.counts.searchResults,15);assert.equal(body.report.counts.candidateIds,6);assert.equal(body.report.counts.nativeRequests,6);assert.equal(body.report.counts.verifiedIds,0);assert.equal(body.report.checks.length,6);assert.deepEqual(body.report.candidates.map(row=>row.id).sort(),Array.from({length:6},(_,n)=>String(Number(ID)+n)).sort());assert.deepEqual(body.report.observations.map(row=>[row.phase,row.pageIndex]),[...Array.from({length:15},(_,n)=>['search',n]),...[0,3,6,9,12].map(n=>['extract',n])].slice(0,body.report.observations.length),'Only trailing optional observations are trimmed after retaining all source links, source counters and checks');assert(body.report.observations.length>0&&body.report.observations.length<20,'Only trailing optional observations are removed to retain source links');assert(Buffer.byteLength(JSON.stringify(body.report))<=15000);assert.equal(s.searches.length,7);assert.equal(s.extracts.length,1);}
   if(mode.startsWith('senat_source_')){
    assert(body.report);assert.deepEqual(body.report.sourceLinks??[],expectedSourceLinks(mode));assert.deepEqual(body.report.counts,{searchRequests:9,searchResults:SOURCE_LINK_CASES[mode].length,candidateIds:0,nativeRequests:0,verifiedIds:0});assert(body.report.sources.every(row=>row.pages===0));assert.deepEqual(body.report.checks,[]);assert.equal(s.searches.length,9);assert.equal(s.extracts.length,0,'Unverified original Search URLs must not trigger extraction');
   }
   if(mode.startsWith('partial_')){
    assert(body.report,'The same failed lookup includes the five source outcomes without a second request');assert.equal(body.report.searches.length,7);assert.deepEqual(body.report.searches.map(row=>row.source),initialIds);assert(body.report.searches.slice(0,4).every(row=>row.outcome==='complete'));assert.deepEqual({...body.report.searches[4],elapsedMs:0},{source:'makina',outcome:'http_error',results:0,elapsedMs:0,upstreamStatus:mode==='partial_noid_auth'?401:mode==='partial_noid_rate'?429:503});assert.equal(body.report.counts.searchResults,mode==='partial_empty_http'?0:mode==='partial_conflict_http'?2:1);assert(body.report.searches[0].results===(mode==='partial_empty_http'?0:1));if(mode==='partial_conflict_http'||mode==='partial_noid_auth'||mode==='partial_noid_rate')assert.equal(s.extracts.length,0,'Known conflicts and credential/quota failures must not incur another extraction');assert.equal(s.searches.length,mode==='partial_empty_http'?9:7);
   }
   if(mode==='observation_no_identity'){
    assert(body.report,'The initial lookup failure includes its own observations without another probe');assert.equal(body.report.code,code);assert.deepEqual(body.report.counts,{searchRequests:9,searchResults:1,candidateIds:1,nativeRequests:1,verifiedIds:0});assert.equal(body.report.checks.length,1);assert.deepEqual(body.report.candidates,[{id:ID,source:'autopotok'}]);assert.equal(body.report.observations.length,1);assert.deepEqual(body.report.observations.map(row=>row.phase),['search']);
    for(const row of body.report.observations){assert.equal(row.source,'autopotok');assert.equal(row.urlId,ID);assert.equal(row.publisherIdHint,true);assert.equal(row.rawPlate,'missing');assert.equal(row.indexedPlate,'missing');assert.equal(row.origin,'encar');assert.equal(row.rawContentPresent,true);assert.equal(row.indexedContentPresent,false);assert.equal(row.imageArrayPresent,true);assert.equal(row.ciImagesPresent,true);assert.equal(row.multiViewPresent,true);}
    assert.equal(s.searches.length,9);assert.equal(s.extracts.length,1,'An unverified gallery candidate may receive only the bounded official confirmation');assert.equal(s.extracts[0].include_images,false);
   }
   if(mode==='photo_one'){assert.deepEqual(body.report.candidates,[{id:ID,source:'trust'}]);assert.equal(body.report.counts.candidateIds,1);assert.equal(body.report.counts.nativeRequests,1);assert.equal(body.report.counts.verifiedIds,0);assert.equal(body.report.checks.length,1);assert.equal(s.extracts.length,1,'A same-page target plate and one CI photo may only trigger one bounded official confirmation');assert.equal(s.extracts[0].include_images,false);}
   if(mode.startsWith('candidate_')){
    assert(body.report);assert.equal(body.report.code,'ENCAR_ID_UNVERIFIED');assert.equal(body.report.counts.verifiedIds,0);const expected=mode==='candidate_bound'?Array.from({length:6},(_,n)=>({id:String(Number(ID)+n),source:n<3?'trust':'senat'})):mode==='candidate_second_id'?[{id:SECOND_ID,source:'autopotok'}]:mode==='candidate_explicit'?[{id:SECOND_ID,source:'trust'}]:[];assert.deepEqual(body.report.candidates??[],expected);assert.equal(body.report.counts.candidateIds,expected.length);if(mode==='candidate_bound'){assert.equal(body.report.counts.searchResults,15);assert.equal(body.report.observations.length,15);}assert(!('id'in body));assert(!('plate'in body));assert.equal(s.searches.length,9);assert.equal(body.report.counts.nativeRequests,Math.min(expected.length,3));assert.equal(body.report.checks.length,Math.min(expected.length,3));assert.equal(s.extracts.length,1,'Only one bounded official or observed foreign-page extraction batch is needed');assert.equal(s.extracts[0].include_images,expected.length===0);
   }
   if(mode==='observation_extreme'){assert(body.report,'A complete bounded report remains below the response cap');assert.equal(body.report.observations.length,20);assert.equal(body.report.checks.length,6);assert.equal(body.report.counts.candidateIds,6);assert.equal(body.report.counts.verifiedIds,0);assert.equal(s.searches.length,7);assert.equal(s.extracts.length,1);assert.equal(s.extracts[0].urls.length,5);}
   reports.push({mode,status,code,searches:s.searches.length,extracts:s.extracts.length,telemetry:s.events.length,...(mode.startsWith('observation_')||mode.startsWith('senat_')?{observations:body.report.observations.length,reportBytes:Buffer.byteLength(JSON.stringify(body)),...(mode.startsWith('senat_')?{sourceLinks:body.report.sourceLinks?.length??0}:{})}:{})});
  }
  for(const [mode,status,code]of [['denied',403,'STAFF_REQUIRED'],['auth_error',502,'AUTH_UNAVAILABLE'],['anonymous',401,'AUTH_FAILED']]){await reset(mode);const response=await call(),body=await response.json();safe(response,body);s=await settled(1);assert.equal(response.status,status);assert.equal(body.code,code);assert(!('report'in body),'Authorization failures cannot expose a provider report');assert.equal(s.searches.length+s.extracts.length,0);reports.push({mode,status});}
  await reset('found');{const response=await noKey.fetch(ORIGIN+'/api/encar-id',stubOptions()),body=await response.json();safe(response,body);s=await settled();assert.equal(response.status,503);assert.equal(body.code,'SEARCH_NOT_CONFIGURED');assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(s.searches.length+s.extracts.length,0);reports.push({mode:'missing-search-key',status:503});}
  await reset('found');{const response=await legacyBrowser.fetch(ORIGIN+'/api/encar-id',stubOptions()),body=await response.json();safe(response,body);s=await settled();assert.equal(response.status,200);assert.equal(body.provider,'overseas');assert.equal(s.searches.length,7);reports.push({mode:'legacy-browser-settings-ignored',status:200});}
  for(const [mode,expected]of [['senat_report_budget','ENCAR_AMBIGUOUS'],['senat_source_home','SEARCH_NO_CANDIDATE'],['senat_source_unsupported','SEARCH_NO_CANDIDATE'],['senat_source_china','SEARCH_NO_CANDIDATE'],['senat_source_dedup','SEARCH_NO_CANDIDATE'],['senat_source_max','SEARCH_NO_CANDIDATE'],['senat_source_wrong_batch','SEARCH_NO_CANDIDATE'],['found','FOUND'],['observation_no_identity','ENCAR_ID_UNVERIFIED'],['candidate_second_id','ENCAR_ID_UNVERIFIED'],['candidate_explicit','ENCAR_ID_UNVERIFIED'],['partial_found_http','FOUND'],['partial_found_invalid','FOUND'],['partial_found_auth','FOUND'],['partial_conflict_http','ENCAR_AMBIGUOUS'],['partial_noid_http','SEARCH_UNAVAILABLE'],['partial_empty_http','SEARCH_UNAVAILABLE'],['photo_agree','FOUND'],['auto_indexed','FOUND'],['senat_doc_pair','FOUND'],['auto_publisher_bare','FOUND'],['auto_publisher_mix_agree','FOUND'],['auto_publisher_mix_conflict','ENCAR_AMBIGUOUS'],['proxy_multi','FOUND'],['proxy_other_source','ENCAR_ID_UNVERIFIED'],['auto_indexed_no_raw','ENCAR_ID_UNVERIFIED'],['wrong_plate','ENCAR_ID_UNVERIFIED'],['conflict','ENCAR_AMBIGUOUS'],['empty','SEARCH_NO_CANDIDATE'],['search_auth','SEARCH_AUTH_FAILED']]){
   await reset(mode);const response=await call(PLATE,{diagnostic:'simple'}),body=await response.json();safe(response,body);s=await settled();assert.equal(response.status,200);assert.equal(body.status,'diagnostic');assert.equal(body.report.code,expected);assert(!('id'in body));assert(!('plate'in body));assert(!JSON.stringify(body).includes(PLATE));assert(body.report.counts.searchRequests<=9);assert(body.report.counts.nativeRequests<=6);assert(body.report.checks.every(check=>['overseas_page','official_page'].includes(check.stateShape)&&!check.preloadedMarker&&!check.nextDataMarker));assert(s.events.filter(event=>event.service==='encar').every(event=>event.adId===null&&event.stage==='provider'));
   if(expected==='FOUND'){assert.equal(body.report.id,ID);assert.equal(body.report.counts.verifiedIds,1);}if(expected==='ENCAR_AMBIGUOUS'){assert(!('id'in body.report));assert.equal(body.report.counts.verifiedIds,0);assert(body.report.checks.every(check=>check.code!=='FOUND'));}reports.push({mode:'diagnostic-'+mode,status:200,code:expected,telemetry:s.events.length,...(mode.startsWith('senat_')?{sourceLinks:body.report.sourceLinks?.length??0,observations:body.report.observations.length,reportBytes:Buffer.byteLength(JSON.stringify(body))}:{})});
   assert.deepEqual(body.report.sources.map(value=>value.source),publisherIds);
   for(const row of body.report.sources){assert.deepEqual(Object.keys(row).sort(),['source','pages','rawPages','plateMatchedPages','explicitIdPages','photoIdPages','extractedPages','failedExtractPages'].sort());for(const name of ['pages','rawPages','plateMatchedPages','explicitIdPages','photoIdPages','extractedPages','failedExtractPages'])assert(Number.isInteger(row[name])&&row[name]>=0&&row[name]<=(name==='extractedPages'||name==='failedExtractPages'?5:27));assert(row.plateMatchedPages<=row.rawPages&&row.rawPages<=row.pages);}
   if(mode==='senat_report_budget'){assert.equal(body.report.sourceLinks.length,3);assert.equal(body.report.counts.searchResults,15);assert.equal(body.report.counts.candidateIds,6);assert.equal(body.report.counts.nativeRequests,6);assert.equal(body.report.counts.verifiedIds,0);assert.equal(body.report.checks.length,6);assert.deepEqual(body.report.candidates.map(row=>row.id).sort(),Array.from({length:6},(_,n)=>String(Number(ID)+n)).sort());assert.deepEqual(body.report.observations.map(row=>[row.phase,row.pageIndex]),[...Array.from({length:15},(_,n)=>['search',n]),...[0,3,6,9,12].map(n=>['extract',n])].slice(0,body.report.observations.length),'Only trailing optional observations are trimmed after retaining all source links, source counters and checks');assert(body.report.observations.length>0&&body.report.observations.length<20);assert(Buffer.byteLength(JSON.stringify(body.report))<=15000);assert.equal(s.searches.length,7);assert.equal(s.extracts.length,1);}
   if(mode.startsWith('senat_source_')){assert.deepEqual(body.report.sourceLinks??[],expectedSourceLinks(mode));assert.equal(body.report.counts.searchResults,SOURCE_LINK_CASES[mode].length);assert.equal(body.report.counts.candidateIds+body.report.counts.nativeRequests+body.report.counts.verifiedIds,0);assert(body.report.sources.every(row=>row.pages===0));assert.equal(s.searches.length,9);assert.equal(s.extracts.length,0);}
   if(mode==='observation_no_identity'||mode==='candidate_second_id'||mode==='candidate_explicit'){const candidateId=mode==='observation_no_identity'?ID:SECOND_ID;assert.deepEqual(body.report.candidates,[{id:candidateId,source:mode==='candidate_explicit'?'trust':'autopotok'}]);assert.equal(body.report.counts.candidateIds,1);assert.equal(body.report.counts.nativeRequests,1);assert.equal(body.report.counts.verifiedIds,0);assert.deepEqual(body.report.checks,[{id:candidateId,code:'ENCAR_STATE_MISSING',stateShape:'official_page',preloadedMarker:false,nextDataMarker:false}]);assert.equal(s.searches.length,9);assert.equal(s.extracts.length,1);}
   if(mode.startsWith('partial_')){
    assert.equal(body.report.searches.length,7);assert.deepEqual(body.report.searches.map(row=>row.source),initialIds);assert(body.report.searches.slice(0,4).every(row=>row.outcome==='complete'));assert.equal(body.report.searches[4].outcome,mode==='partial_found_invalid'?'invalid_response':'http_error');assert.equal(body.report.searches[4].results,0);assert.equal(body.report.counts.searchResults,mode==='partial_empty_http'?0:mode==='partial_conflict_http'?2:1);assert.equal(s.searches.length,mode==='partial_empty_http'?9:7);if(expected==='FOUND')assert.equal(s.extracts.length,0,'A strict completed proof survives an unrelated failed source without extra extraction');
   }
   if(mode==='auto_indexed'){const row=body.report.sources.find(value=>value.source==='autopotok');assert.equal(row.rawPages,1);assert.equal(row.plateMatchedPages,1);assert.equal(row.photoIdPages,1);assert.equal(row.extractedPages,0);}
   if(mode==='auto_indexed_no_raw'){const row=body.report.sources.find(value=>value.source==='autopotok');assert.equal(row.rawPages,0);assert.equal(row.plateMatchedPages,0);assert.equal(row.photoIdPages,0);}
   if(mode==='senat_doc_pair'){const row=body.report.sources.find(value=>value.source==='senat');assert.equal(row.pages,2);assert.equal(row.rawPages,2);assert.equal(row.plateMatchedPages,2);assert.equal(row.explicitIdPages,2);assert.equal(row.photoIdPages,0);assert.equal(row.extractedPages,0);const auto=body.report.sources.find(value=>value.source==='autopotok');assert.equal(auto.pages,1);assert.equal(auto.rawPages,1);assert.equal(auto.plateMatchedPages,0);assert.equal(body.report.counts.searchResults,3);assert.equal(body.report.counts.candidateIds,1);}
   if(mode==='auto_publisher_bare'||mode==='auto_publisher_mix_agree'){const row=body.report.sources.find(value=>value.source==='autopotok');assert.equal(row.pages,1);assert.equal(row.rawPages,1);assert.equal(row.plateMatchedPages,1);assert.equal(row.explicitIdPages,1);assert.equal(row.photoIdPages,0);assert.equal(row.extractedPages,0);assert.equal(body.report.counts.candidateIds,1);}
   if(mode==='auto_publisher_mix_agree'){const row=body.report.sources.find(value=>value.source==='senat');assert.equal(row.pages,2);assert.equal(row.explicitIdPages,2);assert.equal(body.report.counts.searchResults,3);}
   if(mode==='proxy_multi'){const row=body.report.sources.find(value=>value.source==='autopotok');assert.equal(row.pages,1);assert.equal(row.plateMatchedPages,1);assert.equal(row.explicitIdPages,0);assert.equal(row.photoIdPages,1);const observation=body.report.observations.find(value=>value.source==='autopotok'&&value.phase==='search');assert.equal(observation.origin,'missing');assert.equal(observation.ciImagesPresent,true);assert.equal(observation.multiViewPresent,true);assert.equal(body.report.counts.candidateIds,1);assert.equal(s.extracts.length,0);}
  }
  await reset('concurrent');{const responses=await Promise.all([call(),call()]),bodies=await Promise.all(responses.map(response=>response.json()));s=await settled(4);assert(responses.every(response=>response.status===200));assert(bodies.every(body=>body.id===ID&&body.provider==='overseas'));assert.equal(s.auth,2);assert.equal(s.members,2);assert.equal(s.searches.length,7,'Two fresh authorizations share one pending seven-search operation');reports.push({mode:'concurrent-same-scope',auth:2,members:2,searches:7,telemetry:s.events.length});}
  await reset('found');{const response=await call();assert.equal(response.status,200);await response.json();s=await settled();assert.equal(s.searches.length,7,'Settled provider work must not become a result cache');reports.push({mode:'settled-result-not-cached',searches:7});}
  // Exercise the built Worker/API sanitizer with new publishers and official
  // registration fields, including aliases; all identities here are synthetic.
  for(const mode of['official_direct','official_alias','official_alias_wrong','official_triple_alias','official_partial','official_vin'])for(const diagnostic of[false,true]){
   await reset(mode);const extra={...(mode==='official_vin'?{vin:VIN.toLowerCase()}:{}),...(diagnostic?{diagnostic:'simple'}:{})},response=await call(PLATE,extra),body=await response.json();safe(response,body);s=await settled();
   const bad=mode==='official_alias_wrong',ambiguous=mode==='official_triple_alias',found=!bad&&!ambiguous,expected=bad?'ENCAR_ID_UNVERIFIED':ambiguous?'ENCAR_AMBIGUOUS':'FOUND',expectedQueries=['official_partial','official_vin'].includes(mode)?9:7;
   assert.equal(response.status,diagnostic||found?200:ambiguous?409:422,JSON.stringify({mode,diagnostic,body}));assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(s.searches.length,expectedQueries);
   const native=s.extracts.filter(batch=>batch.include_images===false),foreign=s.extracts.filter(batch=>batch.include_images===true),aliases=mode.startsWith('official_alias')||ambiguous;
   assert.equal(native.length,aliases?2:1);assert.equal(foreign.length,['official_partial','official_vin'].includes(mode)?1:0);assert(native.every(batch=>batch.urls.length<=(ambiguous?3:1)&&batch.timeout>=1&&batch.timeout<=7));
   const firstIds=ambiguous?['61000001','61000002','61000003']:mode.startsWith('official_alias')?[SECOND_ID]:[ID];
   assert.deepEqual(native[0].urls,firstIds.map(id=>'https://fem.encar.com/cars/detail/'+id));if(aliases)assert.deepEqual(native[1].urls,(ambiguous?firstIds.map(id=>String(Number(id)+100)):[ID]).map(id=>'https://fem.encar.com/cars/detail/'+id));
   if(mode==='official_vin'){assert.deepEqual(s.searches.slice(7).map(row=>row.body.query),['"'+PLATE+'" Encar','"'+VIN+'" Encar']);assert(s.searches.slice(0,7).every(row=>!row.body.query.includes(VIN)));}
   if(diagnostic||!found){
    const report=body.report;assert.equal(report.code,expected,'Official checks survive the API report sanitizer');assert.deepEqual(report.sources.map(row=>row.source),publisherIds);assert.equal(report.counts.searchRequests,expectedQueries);assert.equal(report.counts.nativeRequests,ambiguous?6:aliases?2:1);assert.equal(report.counts.candidateIds,ambiguous?6:aliases?2:1);assert.equal(report.counts.verifiedIds,found?1:0);assert.equal(report.checks.length,report.counts.nativeRequests);assert(report.checks.every(row=>row.stateShape==='official_page'&&!row.preloadedMarker&&!row.nextDataMarker));
    const verified=report.checks.filter(row=>row.code==='FOUND');assert.equal(verified.length,found?1:0);if(found){assert.equal(report.id,ID);assert.equal(verified[0].id,ID);}else assert(!('id'in report));
    if(aliases){assert(report.checks.filter(row=>row.code==='ENCAR_ID_MISMATCH').length===(ambiguous?3:1));if(bad)assert(report.checks.some(row=>row.id===ID&&row.code==='ENCAR_PLATE_MISMATCH'));}
    assert(report.sources.every(row=>row.plateMatchedPages===0),'Official success does not claim a foreign-page plate match');assert(!('plate'in body));assert(!('id'in body));
   }else assert.deepEqual(body,{ok:true,status:'found',plate:PLATE,id:ID,provider:'overseas'});
   assert(s.events.filter(event=>event.service==='encar').every(event=>event.adId===(found&&!diagnostic?ID:null)));assert(!JSON.stringify(body).includes(VIN));reports.push({mode:(diagnostic?'diagnostic-':'')+mode,status:response.status,code:expected,searches:s.searches.length,foreignExtracts:foreign.length,officialExtracts:native.length});
  }
  for(const extra of[{vin:'invalid'},{vin:'KMHXX00XXPU00000I'},{vin:VIN,vehicleVin:VIN}]){
   await reset('found');const response=await call(PLATE,extra),body=await response.json();safe(response,body);assert.equal(response.status,400);assert.equal(body.code,'INVALID_REQUEST');s=await settled(1);assert.equal(s.auth+s.members+s.searches.length+s.extracts.length,0);reports.push({mode:'invalid-vin-before-auth',status:400});
  }
  // Feedback exclusions cross the compiled route and real provider, including
  // canonical aliases. Search results may still contain a rejected ID; it may
  // not re-enter selectable reports, extraction targets or verified success.
  const excludedCases=[
   {mode:'official_direct',excludeIds:[ID],native:[]},
   {mode:'official_alias',excludeIds:[SECOND_ID],native:[]},
   {mode:'official_alias',excludeIds:[ID],native:[SECOND_ID],hidden:[ID,SECOND_ID]},
   {mode:'official_alias_chain_excluded',excludeIds:[ID],native:[SECOND_ID,'43222222','43999999'],hidden:[ID,SECOND_ID,'43222222'],found:'43999999',searches:9,extracts:4},
   {mode:'observation_no_identity',excludeIds:[ID],native:[]},
   {mode:'senat_doc_pair',excludeIds:[ID],native:[]},
   {mode:'candidate_bound',excludeIds:[0,1,2].map(n=>String(Number(ID)+n)),native:[3,4,5].map(n=>String(Number(ID)+n))},
   {mode:'excluded_strong_next',excludeIds:[ID],native:[SECOND_ID],found:SECOND_ID},
   {mode:'official_excluded_fallback',excludeIds:[ID],native:[SECOND_ID],found:SECOND_ID,searches:9},
   {mode:'official_excluded_budget',excludeIds:[ID,'43222222','43333333'],native:[SECOND_ID],found:SECOND_ID,searches:9},
   {mode:'official_direct',excludeIds:Array.from({length:100},(_,n)=>String(999999999999-n)),native:[ID],found:ID}
  ];
  for(const item of excludedCases)for(const diagnostic of[false,true]){
   await reset(item.mode);const response=await call(PLATE,{excludeIds:item.excludeIds,...(diagnostic?{diagnostic:'simple'}:{})}),body=await response.json();safe(response,body);s=await settled();
   assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(response.status,diagnostic||item.found?200:422,JSON.stringify({item,diagnostic,body}));
   assert.equal(s.searches.length,item.searches??(item.found?7:9),JSON.stringify({mode:item.mode,diagnostic}));assert(s.searches.length<=9);assert(s.extracts.length<=(item.extracts??3));
   const actual=s.extracts.filter(batch=>batch.include_images===false).flatMap(batch=>batch.urls.map(url=>url.split('/').pop()));assert.deepEqual(actual,item.native,item.mode+' exclusion must precede native candidate limits and canonical rechecks');
   for(const id of item.excludeIds){assert(!actual.includes(id));assert(s.extracts.filter(batch=>batch.include_images).every(batch=>batch.urls.every(url=>!new RegExp('(?:^|[^0-9])'+id+'(?:[^0-9]|$)').test(url))),'Rejected source pages cannot be re-extracted');}
   const text=JSON.stringify(body);for(const id of item.hidden??item.excludeIds)assert(!new RegExp('(?:^|[^0-9])'+id+'(?:[^0-9]|$)').test(text),'Rejected or canonical-rejected aliases cannot remain selectable');
   if(diagnostic||!item.found){assert(body.report,'An exclusion report remains valid after API sanitization');assert.notEqual(body.report.code,'REPORT_UNAVAILABLE');assert.equal(body.report.code==='FOUND',!!item.found);assert((body.report.candidates??[]).every(row=>!item.excludeIds.includes(row.id)));assert(body.report.checks.every(row=>!item.excludeIds.includes(row.id)));if(item.found)assert.equal(body.report.id,item.found);}
   else assert.equal(body.id,item.found);
   if(item.mode==='official_alias_chain_excluded'&&body.report)assert.deepEqual(body.report.sourceLinks??[],[],'Both literal and percent-encoded original links to a rejected canonical alias must disappear');
   assert(s.events.filter(event=>event.service==='encar').every(event=>event.adId===(item.found&&!diagnostic?item.found:null)));reports.push({mode:(diagnostic?'diagnostic-':'')+'exclude-'+item.mode,status:response.status,excluded:item.excludeIds.length,native:actual,searches:s.searches.length});
  }
  for(const excludeIds of[null,'43123456',[43123456],[' 43123456'],['43123456','43123456'],['12345'],['1234567890123'],Array.from({length:101},(_,n)=>String(999999999999-n))])for(const diagnostic of[false,true]){
   await reset('found');const response=await call(PLATE,{excludeIds,...(diagnostic?{diagnostic:'simple'}:{})}),body=await response.json();safe(response,body);assert.equal(response.status,400);assert.equal(body.code,'INVALID_REQUEST');assert(!body.report);s=await state();assert.equal(s.auth+s.members+s.searches.length+s.extracts.length,0);reports.push({mode:'invalid-exclusions-before-auth',status:400,diagnostic});
  }
  // Handler/provider/request-state unit suites cover abort/deadline behavior;
  // dispatchFetch cannot prove HTTP disconnect semantics across fixture workers.
  assert.equal(outbound,0);console.log('PASS native compiled overseas Pages lookup: selected publisher registry only, parallel image-enabled search, partial results retained without hiding completed conflicts, bounded per-source outcomes, original safe Senat Search URLs without new queries, unverified candidate IDs isolated from verified success, one observed-URL extraction batch, complete plate fields and source-associated galleries, safe conflicts/errors, bounded source reports, live authorization, production telemetry streams and pending sharing. Synthetic only; real outbound=0, native Encar/Browser Run calls=0.');console.log(JSON.stringify({reports,outbound,nativeCalls:0,browserCalls:0,limitations:['HTTP disconnect cancellation is covered by handler/provider/request-state unit suites, not this dispatchFetch transport.']}));
 }finally{await runtime.dispose();}
})().catch(error=>{console.error(error);process.exitCode=1;});
