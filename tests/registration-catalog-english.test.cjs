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
