const test=require('node:test'),assert=require('node:assert/strict');
const catalog=require('../assets/registration-catalog.js');
const rows=require('../assets/vehicle-catalog.json').records,index=catalog.create(rows);
test('actual S-NOTE vehicle classification reverse lookup, Korean/English labels and trim boundaries',()=>{
  assert.equal(rows.length,14797);
  for(const [name,make] of [['Model Y Long Range','테슬라'],['모델 Y','테슬라'],['EV9','기아'],['기아 EV9','기아'],['E클래스','벤츠'],['gla클래','벤츠'],['GLA','벤츠'],['Gladiator','지프'],['RAV4','도요타'],['K5','기아'],['XC60','볼보']]){
    const result=index.match(name);
    assert.equal(result?.make,make,name);
    assert.equal(result.origin,'');
  }
  for(const name of ['K50','K5x','미등록차량','GLAD','3','현대 EV9'])assert.equal(index.match(name),null,name);
});
test('same label, different makers or origins cannot silently resolve',async()=>{
  const a={group:'TEST',make:'A',market:'KR'};
  assert.equal(catalog.create([a,{...a,make:'B'}]).match('TEST'),null);
  assert.equal(catalog.create([a]).match('TEST').origin,'');
  const d={...a,origin:'국산'},f={...a,origin:'외산'};
  assert.equal(catalog.create([d,d]).match('TEST').origin,'국산');
  assert.equal(catalog.create([d,f]).match('TEST').origin,'');
  const out=await catalog.enrich({model:'TEST',manufacturer:'B'},{index:catalog.create([d])});
  assert.deepEqual(out.data,{model:'TEST',manufacturer:'B'});
});
test('only a complete exact official match can provide a missing origin and identified manufacturer is preserved',async()=>{
  const fields={vehicleType:'중형 승용',model:'Model Y Long Range',registrationFormat:'3',fuelType:'전기'};
  const row={category:'passenger',kind:'format',format:'3',make:'TESLA',eco:true,name:fields.model,fuel:'전기',origin:'imported'};
  const get=(candidates,total=candidates.length)=>catalog.enrich(fields,{index,search:async()=>({candidates,total})});
  const ok=await get([row]);assert.equal(ok.data.manufacturer,'테슬라');assert.equal(ok.data.origin,'외산');
  assert.equal(ok.derived.manufacturer,'차량분류표');assert.ok(!fields.manufacturer);
  for(const input of [get([row],2),get([{...row,name:'Model Y RWD'}]),get([{...row,format:'03'}]),get([row,{...row,origin:'domestic'}])]){
    assert.equal((await input).data.origin,undefined);
  }
});

test('exclude only the requested truck groups during this review',()=>{
  for(const name of ['현대 포터2 초장축','포터 Ⅱ','기아 봉고3 킹캡','봉고Ⅲ'])assert.ok(catalog.excludedTruck({name}),name);
  for(const name of ['봉고III 미니버스','포터20','EV9','GLA클래'])assert.equal(catalog.excludedTruck({name}),false);
});

test('class aliases resolve the catalog group without guessing generation or matching a different vehicle',async()=>{
  for(const label of ['gla클래','GLA-클래','GLA 클래스','GLA-Class','GLA 250 4MATIC','벤츠 GLA클래','ＧＬＡ','GLA']){
    const record=index.match(label);
    assert.equal(record?.group,'GLA-클래스',label);
    assert.equal(record.make,'벤츠');
  }
  assert.equal(index.match('GLC클래')?.group,'GLC-클래스');
  assert.equal(index.match('Gladiator Rubicon')?.make,'지프');
  for(const name of ['GLAX','GLAD','GLA클래X','지프 GLA클래'])assert.equal(index.match(name),null,name);
  const ambiguous=catalog.create([...rows,{make:'다른 제조사',group:'GLA'}]);
  assert.equal(ambiguous.match('GLA'),null);
  const result=await catalog.enrich({model:'gla클래'},{index});
  assert.deepEqual(result.data,{model:'gla클래',manufacturer:'벤츠'});
});

test('all classified names agree with the snapshot or are left for manual review',()=>{
  for(const key of ['model_group_value','model_group_eng_name','model_value']){
    const makers=new Map();
    for(const row of rows){
      if(!row[key])continue;
      if(!makers.has(row[key]))makers.set(row[key],new Set());
      makers.get(row[key]).add(row.manufacturer_value);
    }
    let found=0;
    for(const [name,valid] of makers){
      const result=index.match(name);
      if(!result)continue;
      assert.equal(valid.size,1,name);
      assert.ok(valid.has(result.make),name);
      found++;
    }
    assert.ok(found>makers.size*0.95,key);
  }
});
