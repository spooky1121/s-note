const test=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../assets/registration-catalog.js');

// Project the verified snapshot as the app does. Exercise family selection
// independently of any document, image, account or price service.
const rows=require('../assets/vehicle-catalog.json').records.map(r=>({
  ...r,make:r.manufacturer_value,group:r.model_group_value,model:r.model_value,
  grade:r.badge_value||'',subgrade:r.badge_detail_value||''
}));
const previous=global.SnoteVehicleCatalog;
test.before(()=>{global.SnoteVehicleCatalog={version:()=>1,rows:()=>rows};});
test.after(()=>{
  if(previous===undefined)delete global.SnoteVehicleCatalog;
  else global.SnoteVehicleCatalog=previous;
});
const index=catalog.create(rows);

test('bilingual names must agree with the catalogue and retain their group',()=>{
  for(const [name,group] of [['싼타페(SANTA FE)','싼타페'],['그랜드스타렉스(GRAND STAREX)','스타렉스'],
    ['투싼(TUCSON)','투싼'],['그랜저 하이브리드(GRANDEUR HYBRID)','그랜저']]){
    const row=catalog.detail(name);
    assert.deepEqual([row.make,row.group,row.id],['현대',group,''],name);
  }
  for(const name of ['투싼(SORENTO)','그랜드스타렉스(SANTA FE)','현대 카니발리무진'])assert.equal(index.match(name),null,name);
  assert.equal(catalog.detail('투싼(TUCSON)','기아'),null);
  for(const name of ['쏘렌토','그랜저','GV80','G80']){
    const row=catalog.detail(name);
    assert.deepEqual([row.generation,row.grade,row.id],['','',''],name);
  }
});

test('attached body and variant names require a listed badge and respect maker boundaries',()=>{
  for(const [title,make,group] of [['짚 랭글러 루비콘','지프','랭글러'],['짚랭글러스포츠','지프','랭글러'],
    ['짚레니게이드2.4','지프','레니게이드'],['카니발리무진','기아','카니발'],['카니발하이리무진','기아','카니발']]){
    const row=catalog.detail(title);
    assert.deepEqual([row.make,row.group,row.grade,row.id],[make,group,'',''],title);
  }
  for(const title of ['짚랭글러미등록','짚레니게이드2.35','카니발리무진X','짚투싼'])assert.equal(index.match(title),null,title);
  assert.equal(catalog.detail('짚 랭글러','현대'),null);
});

test('complete badge codes distinguish Mercedes classes and BMW GT families without guessing trim',()=>{
  for(const [title,make,group] of [
    ['E300','벤츠','E-클래스'],['C200','벤츠','C-클래스'],['Mercedes-Benz GLC300 e 4MATIC','벤츠','GLC-클래스'],
    ['BMW 320d','BMW','3시리즈'],['BMW 320d Gran Turismo','BMW','그란투리스모 (GT)'],
    ['BMW 630i GT','BMW','그란투리스모 (GT)'],['BMW 630i','BMW','6시리즈'],
    ['BMW 520d xDrive','BMW','5시리즈'],['BMW X1 xDrive20d','BMW','X1']
  ]){
    const row=catalog.detail(title);
    assert.deepEqual([row.make,row.group,row.generation,row.grade,row.id],[make,group,'','',''],title);
  }
  for(const name of ['E999','E300X','Mercedes-Benz GLC399','BMW 520d Gran Turismo',
    'BMW 520z','BMW Xl xDrive20d','현대 E300','지프 GLC300'])assert.equal(index.match(name),null,name);
  const ambiguous=catalog.create([...rows,{make:'다른 브랜드',group:'E300'}]);
  assert.equal(ambiguous.match('E300'),null);
  assert.equal(ambiguous.match('벤츠 E300').group,'E-클래스');
});

test('origin may use a complete, unanimous notice result without changing raw names or price matching',async()=>{
  const fields={model:'BMW 330e',vehicleType:'중형 승용',registrationFormat:'EX-99',fuelType:'하이브리드(휘발유+전기)'};
  const row={name:'330e',make:'BMW',category:'passenger',format:'EX-99',kind:'format',origin:'imported',eco:true,fuel:'하이브리드'};
  const read=(candidates,extra={},data=fields)=>catalog.enrich(data,{index,search:async()=>({candidates,total:candidates.length,...extra})});
  const {data,derived}=await read([row]);
  assert.deepEqual(data,{...fields,manufacturer:'BMW',origin:'외산'});
  assert.equal(derived.origin,'2027 고시 형식표');
  assert.deepEqual(catalog.exactRows({total:1,candidates:[row]},{name:fields.model,category:'passenger',format:fields.registrationFormat},index.match(fields.model)),[]);
  const domestic={...row,name:'투싼',make:'현대',eco:false,fuel:'',origin:'domestic'};
  assert.equal((await read([domestic],{},{...fields,model:'투싼(TUCSON)',fuelType:'휘발유(무연)'})).data.origin,'국산');
  for(const result of [
    read([row],{total:2}),read([row],{strict:true}),read([row],{formatMissing:true}),
    read([row,{...row,origin:'domestic'}]),read([{...row,format:'EX99'}]),read([{...row,make:'현대'}]),
    read([{...row,category:'van'}]),read([{...row,name:'330e Premium'}]),read([{...row,fuel:'전기'}]),
    read([domestic],{},{...fields,model:'투싼(TUCSON)',manufacturer:'기아',fuelType:'경유'})
  ])assert.equal((await result).data.origin,undefined);
});
