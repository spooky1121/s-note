import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {evFamily} from '../assets/quote-ev-names.mjs';
import {createQuoteRegistry} from '../assets/quote-registry.mjs';
import {quoteRelief} from '../assets/quote-transfer.mjs';
import manifest from '../assets/quote-rules/manifest.mjs';

const environmentalCsv=await readFile(new URL('../assets/quote-rules/environmental_vehicle_registry.csv',import.meta.url),'utf8');
const registry=createQuoteRegistry({environmentalCsv,versions:manifest});
const day='2027-01-02';
const columns=environmentalCsv.replace(/^\uFEFF/,'').trim().split(/\r?\n/).slice(1).map(line=>
  [...line.matchAll(/(?:"((?:[^"]|"")*)"|([^,]*))(?:,|$)/g)].map(m=>(m[1]??m[2]??'').trim())).filter(r=>r[1]==='BEV');
const listed=columns.map(r=>({row:r[14],make:r[2],name:r[3],efficiency:r[4],rangeKm:r[7],
  voltage:r[8].split('/')[0],capacity:r[8].split('/')[1]||'',tires:r[10],drive:r[11],from:r[12],until:r[13]}));
const quote=(car,changes={})=>{
  const v={technology:'BEV',category:'passenger',use:'private',fuel:'전기',cc:0,acquiredOn:day,...car,...changes};
  return quoteRelief(v,registry.matchEco({...v,model:v.name,transferDate:v.acquiredOn}),2800000,false,manifest.eco);
};
const row=n=>listed.find(x=>x.row.split(';').includes(String(n)));

test('every active ordinary passenger BEV in the notice is deductible and every other row is held',()=>{
  const active=listed.filter(x=>x.from<=day&&(!x.until||x.until>day));
  assert.equal(listed.length,858);
  assert.equal(active.length,707);
  const held=active.filter(x=>quote(x).discountWon===0);
  assert.equal(active.length-held.length,565);
  assert.deepEqual(held.filter(x=>evFamily(x.make,x.name)),[]);
  for(const word of ['봉고','포터','PV5','STARIA','레이 EV','ST1','TWIZY','토레스 EVX VAN','MUSSO','CEVO','MASADA','T4K'])
    assert.ok(held.some(x=>x.name.includes(word)),word);
  for(const x of listed.filter(x=>x.until&&x.until<=day))assert.equal(quote(x).discountWon,0,x.row);
});

test('S-NOTE catalog and registration names reach the listed car only with the same certified figures',()=>{
  for(const [n,make,name,drive] of [[11,'기아','EV6','RWD'],[5,'기아','니로 EV','전륜구동'],[3,'기아','쏘울 부스터 EV','FWD'],
    [192,'현대','코나 일렉트릭','전륜구동'],[194,'현대','코나 일렉트릭 (SX2)','전륜구동'],[191,'현대','더 뉴 아이오닉 일렉트릭','전륜구동'],
    [246,'제네시스','일렉트리파이드 GV70','4륜구동(상시)'],[239,'제네시스','일렉트리파이드 G80 (RG3)','AWD'],[254,'현대','캐스퍼 일렉트릭','전륜구동'],
    [433,'KG모빌리티(쌍용)','토레스 EVX','전륜구동'],[432,'KG모빌리티(쌍용)','코란도 EV (이모션)','전륜구동'],[70,'르노코리아(삼성)','SM3 Z.E.','전륜구동'],
    [71,'르노코리아(삼성)','조에','전륜구동'],[73,'르노코리아(삼성)','세닉','전륜구동'],[264,'쉐보레(GM대우)','볼트 EV','전륜구동'],[266,'쉐보레(GM대우)','볼트 EUV','전륜구동'],
    [407,'푸조','e-208 2세대','전륜구동'],[413,'푸조','e-2008 2세대','전륜구동'],[422,'시트로엥/DS','DS3 크로스백','전륜구동'],[429,'지프','어벤저','전륜구동'],
    [188,'닛산','리프 (ZE1)','전륜구동'],[289,'테슬라','모델 3','4WD']]){
    const car={...row(n),make,name,drive},result=quote(car);
    assert.equal(result.discountWon,900000,name);
    assert.equal(result.eco.status,'확정',name);
    for(const key of ['efficiency','voltage','capacity','rangeKm','tires','drive'])
      assert.equal(quote(car,{[key]:''}).discountWon,0,name+' '+key);
    assert.equal(quote(car,{rangeKm:Number(car.rangeKm)+1}).discountWon,0,name);
    assert.equal(quote(car,{tires:'999/55R19'}).discountWon,0,name);
    assert.equal(quote(car,{make:'BYD'}).discountWon,0,name);
  }
  assert.match(quote({...row(246),make:'제네시스',name:'일렉트리파이드 GV70'}).eco.reason,/고시 차명 ‘GV70’/);
  assert.equal(quote({...row(11),name:'EV6',drive:'4륜구동'}).discountWon,0);
});

test('two IONIQ 5 rows have a tyre size in the drive column and duplicates name one car',()=>{
  for(const n of [199,200])assert.equal(quote({...row(n),name:'아이오닉5',make:'현대',drive:'후륜구동'}).discountWon,900000);
  for(const n of [199,200])assert.equal(quote({...row(n),name:'아이오닉5',make:'현대',drive:''}).discountWon,0);
  const twins=listed.filter(x=>/Model Y Premium Long Range AWD|Polestar 4 Coupe Rear Motor/.test(x.name));
  assert.ok(twins.length);
  for(const x of twins)assert.equal(quote(x).discountWon,900000,x.row);
});

test('rows with one set of figures and different names need every candidate to be listed on that day',()=>{
  const ev9=quote({...row(29),name:'EV9'});
  assert.equal(ev9.discountWon,900000);
  assert.match(ev9.eco.reason,/EV9 \(6인승\) · EV9 \(7인승\)/);
  // Same figures, one name already excluded: only the exact name may decide.
  const lines=environmentalCsv.trim().split(/\r?\n/);
  const sample=(name,until,no)=>'2,BEV,기아,'+name+',4.0,km/kWh,,400,500 / 180,,255/60R19,후륜구동,2023-05-30,'+until+','+no;
  const mixed=createQuoteRegistry({versions:manifest,environmentalCsv:[lines[0],sample('EV9 가형','2026-12-20','9001'),sample('EV9 나형','','9002')].join('\n')});
  const at=name=>mixed.matchEco({technology:'BEV',make:'기아',model:name,efficiency:'4.0',voltage:500,capacity:180,rangeKm:400,
    drive:'후륜구동',tires:'255/60R19',transferDate:day});
  assert.equal(at('EV9').status,'확인 필요');
  assert.match(at('EV9').reason,/고시에 적힌 차명을 정확히/);
  assert.equal(at('EV9 나형').status,'가능');
  assert.equal(at('EV9 가형').status,'불가능');
});

test('hybrids, cargo, light cars and names without one passenger meaning have no family',()=>{
  for(const [make,name] of [['현대','아이오닉 하이브리드'],['현대','코나 하이브리드'],['현대','그랜저'],['현대','캐스퍼'],['현대','포터Ⅱ 일렉트릭'],
    ['현대','ST1'],['현대','스타리아 일렉트릭'],['현대','STARIA LOUNGE ELECTRIC'],['기아','더 뉴 니로 2세대'],['기아','레이 EV'],['기아','더 뉴 기아 레이 EV'],['기아','PV5'],
    ['기아','봉고III EV'],['기아','쏘울'.concat(' 가솔린')],['KG모빌리티(쌍용)','토레스'],['KG모빌리티(쌍용)','토레스 EVX VAN'],['KG모빌리티(쌍용)','토레스 EVX 밴'],
    ['KG모빌리티(쌍용)','무쏘 EV (O100)'],['KG모빌리티(쌍용)','코란도'],['르노코리아(삼성)','트위지'],['르노코리아(삼성)','SM3'],['벤츠','GLC 300'],['포르쉐','카이엔'],
    ['볼보','XC40'],['미니','쿠퍼 컨트리맨'],['BMW','320i'],['푸조','2008'],['','EV6'],['기아','']]){
    assert.equal(evFamily(make,name),null,make+' '+name);
  }
});
