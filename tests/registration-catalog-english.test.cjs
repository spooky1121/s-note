const test=require('node:test'),assert=require('node:assert/strict');
const catalog=require('../assets/registration-catalog.js');
const rows=require('../assets/vehicle-catalog.json').records.map((r,i)=>({
  ...r,make:r.manufacturer_value,group:r.model_group_value,model:r.model_value,
  grade:r.badge_value||'',subgrade:r.badge_detail_value||'',id:'row-'+i
}));
const previous=global.SnoteVehicleCatalog;
test.before(()=>{global.SnoteVehicleCatalog={version:()=>1,rows:()=>rows};});
test.after(()=>{if(previous)global.SnoteVehicleCatalog=previous;else delete global.SnoteVehicleCatalog;});

test('certificate make spellings, run-together names and bilingual families query the shipped catalogue',async()=>{
  for(const [title,make,group] of [
    ['mercedes -benz GLC300 e 4MATIC','벤츠','GLC-클래스'],
    ['Mercedes–Benz E 300 e 4MATIC','벤츠','E-클래스'],
    ['MercedesBenzE300','벤츠','E-클래스'],['Benz E300','벤츠','E-클래스'],
    ['메르세데스-벤츠 C200','벤츠','C-클래스'],['Mercedes AMG C43','벤츠','C-클래스'],
    ['비엠더블유 520d','BMW','5시리즈'],['KIA CARNIVAL','기아','카니발'],
    ['토요타 CAMRY HYBRID','도요타','캠리'],['MINI Cooper Clubman','미니','클럽맨'],
    ['MINl Cooper five-door','미니','쿠퍼'],['디스커버리43.0D','랜드로버','디스커버리'],
    ['제네시스 쿠페(GENESIS Coupe)','현대','제네시스'],['Jeep Sahara','지프','랭글러'],
    ['BMW 42Oi Convertible','BMW','4시리즈']
  ]){
    const found=catalog.detail(title);
    assert.deepEqual([found?.make,found?.group],[make,group],title);
    const {data}=await catalog.enrich({model:title});
    assert.deepEqual([data.manufacturer,data.model],[make,title],title);
  }
  assert.equal(catalog.detail('E300','Mercedes -Benz').make,'벤츠');
  assert.equal((await catalog.enrich({model:'mercedes -benz'})).data.manufacturer,'벤츠');
  assert.equal(catalog.detail('mercedes -benz'),null);
});
test('only a complete unambiguous title can select a specific grade and trim',()=>{
  for(const [title,model,grade,trim=''] of [
    ['BMW G60 520i M Sport','5시리즈 (G60)','520i M 스포츠'],
    ['Mercedes -benz E-Class W214 E300 4MATIC AMG Line','E-클래스 W214','E300 4MATIC AMG Line'],
    ['Audi A6 C8 45 TFSI Quattro Premium','A6 (C8)','45 TFSI 콰트로 프리미엄'],
    ['Hyundai Santa Fe MX5 HEV 1.6 2WD Calligraphy','싼타페 (MX5)','HEV 1.6 2WD','캘리그래피'],
    ['Tesla Model Y Long Range AWD','모델 Y','롱 레인지 AWD'],
  ]){
    const row=catalog.detail(title);
    assert.deepEqual([row?.generation,row?.grade,row?.subgrade],[model,grade,trim],title);
    assert.ok(rows.find(r=>r.id===row.id&&r.model===model&&r.grade===grade&&r.subgrade===trim));
  }
  for(const title of ['BMW 520i','Benz E300','Jeep Sahara','BMW 42Oi Convertible','MercedesBenz E300e']){
    assert.equal(catalog.detail(title)?.id,'',title);
  }
});
test('distinctive grade and trim fields can identify a family without exposing generic ambiguous equipment',()=>{
  const car={make:'테스트',manufacturer_eng_name:'Test',group:'그룹',model_group_eng_name:'Family',model:'그룹 S',grade:'표준',subgrade:'특별판',id:'1',
    badge_eng_name:'ZX520',badge_detail_eng_name:'LUX760'};
  const read=(name,rest=[])=>catalog.detail(name,'',{rows:()=>[car,...rest]});
  assert.equal(read('Test ZX520').group,'그룹');
  assert.equal(read('Test LUX760').group,'그룹');
  assert.equal(read('Test Family ZX520 LUX760').id,'1');
  assert.equal(read('Test Family ZX520').id,'');
  assert.equal(read('Test LUX760',[{...car,group:'다른 그룹'}]),null);
  assert.equal(read('Test Family ZX520 LUX760',[{...car,id:'2'}]).id,'');
  for(const title of ['E300X','Benz GLC 399','BMW xDrive20i','VW E300','현대 E300','E999','Nissan Versa','Porte',
    'BMW 520d Gran Turismo','A6X','BMW 520z','Tesla Performance','Jeep Premium','K50','투싼(SORENTO)','쏘나타 (AVANTE)','Tesla Model Y (모델 3)','BMW 320i (F34)',
    '현대 N Line 2WD','현대 5DR','Audi 8TA','Audi 30 TDI','현대 Q30','Genesis']){
    assert.equal(catalog.detail(title),null,title);
  }
  assert.equal(catalog.detail('Mercedes-Benz E300','BMW'),null);
  assert.equal(catalog.detail('BMW 520i','벤츠'),null);
});

test('English generation codes resolve through the bilingual family without guessing a trim',()=>{
  for(const [name,generation] of [['BMW 5 Series G60','5시리즈 (G60)'],['Mercedes Benz E Class W214','E-클래스 W214'],
    ['Hyundai AVANTE CN7','아반떼 (CN7)'],['Genesis Coupe','제네시스 쿠페']]){
    const row=catalog.detail(name);
    assert.deepEqual([row?.generation,row?.id],[generation,''],name);
  }
});

test('independent family, body and engine clues recover aliases without guessing trim IDs',()=>{
  for(const [title,make,group] of [
    ['볼보XC40B4 AWD','볼보','XC40'],['볼보 XC6OB6 AWD','볼보','XC60'],
    ['BMW ActiveHybrid 3','BMW','3시리즈'],['BMW 620d xDrive S','BMW','그란투리스모 (GT)'],
    ['렉서스 NX30Oh','렉서스','NX'],['3MW Z4 sDrive20i','BMW','Z4'],
    ['팔리세이드(PAUSADE)','현대','팰리세이드'],['펠리세이드(PALISADE)','현대','팰리세이드'],
    ['짠타페(SANTAFE)','현대','싼타페'],['그랜저하이브리드(GRANDEURHYBRI)','현대','그랜저'],
    ['투산(TUCSON)','현대','투싼'],['Mustana 2.3L Coupe','포드','머스탱'],
    ['니로하이브리드','기아','니로'],['타이칸(High. 5인승)','포르쉐','타이칸']
  ]){
    const hit=catalog.detail(title);
    assert.deepEqual([hit?.make,hit?.group,hit?.id],[make,group,''],title);
  }
  for(const title of ['볼보 XC6OB9 AWD','3MW E300','투산(SORENTO)','BMW 520d Gran Turismo',
    'Mustana 9.5L Coupe','Mustana 2.3L','i30','그랜저(SONATA)']){
    assert.equal(catalog.detail(title),null,title);
  }
});

test('an exact and unanimous official format may identify the family of a shared name only',async()=>{
  const doc={model:'i30',registrationFormat:'QA55X',engineType:'A1',vehicleType:'중형 승용'};
  const row={kind:'format',category:'passenger',make:'현대',name:'i30',format:'QA55X',origin:'국산'};
  const result={total:1,candidates:[row]};
  const attempt=(fields=doc,res=result)=>catalog.enrich(fields,{search:async()=>res});
  const found=await attempt();
  assert.deepEqual(found,{data:doc,derived:{},family:{make:'현대',group:'i30',familyCode:'001/001'}});
  assert.deepEqual((await attempt({...doc,model:''})).family,found.family);
  const mixed={total:2,candidates:[row,{...row,make:'인피니티',name:'I30'}]};
  for(const bad of [mixed,{...result,strict:true},{...result,formatMissing:true},{...result,total:2},
    ...[{format:'QA55'},{kind:'prefix'},{category:'truck'},{name:'투싼'},{make:'미등록'}]
      .map(change=>({total:1,candidates:[{...row,...change}]}))]){
    assert.deepEqual(await attempt(doc,bad),{data:doc,derived:{}});
  }
  for(const change of [{engineType:''},{registrationFormat:'QA5'},{registrationFormat:'12345'},
    {conflicts:['model']},{origin:'외산'},{manufacturer:'BMW'},{vehicleType:''}]){
    const fields={...doc,...change};
    assert.deepEqual(await attempt(fields),{data:fields,derived:{}});
  }
  assert.deepEqual(await catalog.enrich(doc,{search:async()=>{throw Error('offline');}}),{data:doc,derived:{}});
});

test('Korean and English aliases share the exact provider code pair across all trims',()=>{
  for(const [code,names] of [
    ['013/034',['mercedes -benz GLC300 e 4MATIC','벤츠 GLC-클래스','Mercedes-Benz GLC-Class']],
    ['001/058',['팰리세이드','펠리세이드(PALISADE)','Hyundai Palisade']],
    ['012/003',['비엠더블유 520d','BMW 530i','BMW 5 Series G60']],
    ['054/002',['MINI Cooper Clubman','미니 클럽맨']]
  ]){
    for(const name of names)assert.equal(catalog.detail(name)?.familyCode,code,name);
  }
  const row=rows.find(r=>r.group==='팰리세이드');
  assert.equal(catalog.create([row,{...row,model_group_code:'999'}]).match('팰리세이드'),null);
  const sameGroupCode={...row,make:'테스트',group:'시험차',manufacturer_code:'888'};
  assert.equal(catalog.create([row,sameGroupCode]).match('시험차').familyCode,'888/058');
});

test('a powertrain on its own cannot pick the first generation or its grade',()=>{
  for(const title of ['TOYOTA CAMRY HYBRID','토요타 CAMRY HYBRID','도요타 캠리 하이브리드','니로 EV']){
    const hit=catalog.detail(title);
    assert.deepEqual([hit?.generation,hit?.grade,hit?.id],['','',''],title);
  }
  assert.equal(catalog.detail('BMW 320d xDrive Gran Turismo')?.group,'그란투리스모 (GT)');
  assert.equal(catalog.detail('BMW 520d xDrive Gran Turismo'),null);
  assert.equal(catalog.detail('BMW 620d X5'),null);
});

test('a conflicting printed fuel blocks a format-only family match',async()=>{
  const doc={model:'',vehicleType:'중형 승용',registrationFormat:'CV1AFA-G2-G7A',engineType:'D4XX'};
  const row={kind:'format',category:'passenger',format:doc.registrationFormat,make:'기아',name:'EV6',eco:true,fuel:'전기'};
  const read=(fuelType,candidate=row)=>catalog.enrich({...doc,fuelType},{search:async()=>({total:1,candidates:[candidate]})});
  assert.equal((await read('경유')).family,undefined);
  assert.equal((await read('전기',{...row,eco:false,fuel:'',name:'카니발'})).family,undefined);
  assert.equal((await read('전기')).family.group,'EV6');
});
