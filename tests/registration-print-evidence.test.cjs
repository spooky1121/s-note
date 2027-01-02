'use strict';
// Facts from other cells of the same certificate, and digests shared by two
// photographs of one car. Invented vehicles; the catalogue file is public data.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const records=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/vehicle-catalog.json'),'utf8')).records;
globalThis.SnoteVehicleCatalog={rows:()=>records,version:()=>'test'};
const {nameEvidence,nameClash,formatInVin,typeEvidence}=require('../assets/registration-catalog.js');
const {unproven,unsupported,doubts,missingTop}=require('../assets/registration-comparison.js');
const {cover,check,createLedger}=require('../assets/registration-second-read.js');
const {uncertain}=require('../assets/registration-region-learning.js');
const KM='KMHL341ABNU123456',KN='KNAPH81GBNU123456';

test('a name passes only as a whole listed name backed by its English pair or its type code',()=>{
  const yes=[['그랜저(GRANDEUR)','GN7BDC-T-P',KM],['쏘나타(SONATA)','ZZ9',KM],['팰리세이드(PALISADE)','',KM],['모닝(MORNING)','JA51BA1-S',KN],
    ['GV70','JK1BDA-L9-G3A',KM],['GV80','JX7BDLC-0G3A',KM],['스타리아','US4-J11D',KM],['투싼 하이브리드','NX4H-G5S',KM],['스포티지 하이브리드','NQ5H5GBA-T8DF-G5A',KN],['그랜드스타렉스','TQ-3JC4A8-1',KM],
    ['포터Ⅱ(PORTERⅡ)','HR-E6S7D-1',KM],['카운티(COUNTY)','',KM],['봉고Ⅲ 1톤','PU18H3D-5',KN]];
  for(const [model,registrationFormat,vin] of yes)assert.equal(nameEvidence({model,registrationFormat},vin),true,model);
  const no=[['그렌저(GRANDEUR)','GN7BDC-T-P',KM],['그랜저(GRANDFUR)','GN7BDC-T-P',KM],['쏘나타(GRANDEUR)','DN8N',KM],
    ['GV80','JK1BDA-L9-G3A',KM],['GV70','JX7BDLC-0G3A',KM],['G70','JK1BDA-L9-G3A',KM],['GV70','',KM],['GV70','A22-B7',KM],
    ['그랜저(GRANDEUR)','GN7BDC-T-P',KN],['그랜저(GRANDEUR)','GN7BDC-T-P',''],['스타리이','US4-J11D',KM],['투싼 하이브리','NX4H-G5S',KM],
    ['아이오닉5(IONIQ5)','CE-L7B-3',KM],['아이오닉6(IONIQ6)','NE-L7B-3',KM],['BMW 520d xDrive','JC51','WBAJC5109NG123456'],['Mercedes-Benz E250','213045','WDD2130451A123456'],
    ['쏘나타','Z',KM],['포터Ⅱ(PORTERI)','HR-E6S7D-1',KM],['포표Ⅱ','HR-E6',KM],['봉고Ⅲ 1톤','PU18H3D-5',KM],['봉고Ⅲ 1톤','HR18',KN],['봉고Ⅱ 1톤','PU18',KN],['없는 차','GN7',KM],['','GN7',KM]];
  for(const [model,registrationFormat,vin] of no)assert.equal(nameEvidence({model,registrationFormat},vin),false,model+' '+registrationFormat);
  assert.equal(nameEvidence({model:'그랜저(GRANDEUR)',manufacturer:'기아'},KM),false);
  assert.equal(nameEvidence({model:'그랜저(GRANDEUR)',conflicts:['model']},KM),false);
});

test('a type code repeated in the VIN supports only that exact code of those makers',()=>{
  assert.equal(formatInVin('JC51','WBAJC5109NG123456'),true);assert.equal(formatInVin('213045','WDD2130451A123456'),true);
  for(const [f,v] of [['JC57','WBAJC5109NG123456'],['JC-51','WBAJC5109NG123456'],['JC51.','WBAJC5109NG123456'],['J C51','WBAJC5109NG123456'],['213 045','WDD2130451A123456'],['213.045','WDD2130451A123456'],['JC51.','WBAJC5709NG123456'],['213046','WDD2130451A123456'],['003','5YJ0031EB0NF12345'],['JC51','KMHJC5109NU123456'],['JC51',''],['','WBAJC5109NG123456']])assert.equal(formatInVin(f,v),false,f+v);
});

test('these facts close only their own cell and never a clear contradiction',()=>{
  const data={vehicleType:'대형 승용',model:'GV70',registrationFormat:'JC51',specManagementNumber:'A01-2-00012-0071-1220',seatingCapacity:5,grossWeightKg:2220,maxPayloadKg:0,displacementCc:2497,fuelType:'휘발유(무연)',engineType:'G4KR'};
  const open=(d,t,a={})=>unproven(d,{again:a},t);
  assert.deepEqual(open(data,{nameSeen:true,formatInVin:true}).open,['specManagementNumber','seatingCapacity','grossWeightKg','displacementCc']);
  assert.deepEqual(open(data,{nameSeen:true,formatInVin:true},{model:'differ',registrationFormat:'differ',fuelType:'differ'}).differ,['model','registrationFormat','fuelType']);
  for(const change of [{fuelType:'경유'},{engineType:'N'},{engineType:''},{fuelType:'전기'},{model:'투싼 하이브리드'},{fuelType:'하이브리드(휘발유+전기)'},{fuelReview:true}])assert(open({...data,...change},{}).open.includes('fuelType'),JSON.stringify(change));
  assert.equal(doubts({...data,fuelType:'경유'}).length,1,'A contradicting engine code is still questioned');
});

test('a restored digit may be settled by the device, an electric fuel and a mixed O may not',()=>{
  const again={specManagementNumber:'agree',modelYear:'agree',firstRegistrationDate:'agree',fuelType:'agree',registrationFormat:'agree'};
  assert.deepEqual(unsupported({modelYear:'2022',firstRegistrationDate:'2022-01-02',restored:['specManagementNumber','modelYear','firstRegistrationDate']},{again}),[]);
  assert.equal(unsupported({restored:['specManagementNumber']},{again:{specManagementNumber:''}}).length,1);
  assert.equal(unsupported({fuelType:'전기',restored:['fuelType']},{again}).length,1);assert.equal(unsupported({formatReview:true},{again}).length,1);
  assert.equal(unsupported({formatReview:true},{formatInVin:true}).length,0);
});

test('three confirmed cars with the engine support its displacement across body types, two do not',()=>{
  const car=i=>({id:'e'+i,plate:'12가'+(1000+i),vin:'KNAMC81FBNU'+(200000+i),registrationFormat:'YP8',registrationEvidence:{name:'다른 차',format:'YP8',engineType:'G4KR',specManagementNumber:'A08-1-00001-0001-1311',displacementCc:2497,reviewed:true}});
  const scan={model:'GV70',registrationFormat:'JK1',engineType:'G4KR',displacementCc:2497,vin:KM,plate:'34나5678'},cars=n=>Array.from({length:n},(_,i)=>car(i));
  assert.equal(typeEvidence(scan,cars(3)).known.displacementCc,true);assert.equal(typeEvidence(scan,cars(2)).known.displacementCc,undefined);
  assert.equal(typeEvidence({...scan,displacementCc:2437},cars(3)).known.displacementCc,undefined);
  assert.equal(typeEvidence(scan,[...cars(2),{...car(1),id:'copy'}]).known.displacementCc,undefined,'A duplicate is not a third car');
  const withdrawn=cars(3);withdrawn[0].registrationEvidence.reviewed=false;assert.equal(typeEvidence(scan,withdrawn).known.displacementCc,undefined);
  const suggested=cars(3);suggested[0].registrationEvidence.assisted=true;assert.equal(typeEvidence(scan,suggested).known.displacementCc,undefined);
});

test('overlapping parts must be exact, unique in place and leave no gap',()=>{
  const name='Mercedes-Benz GLC300 e 4MATIC';
  assert.equal(cover(name,['MERCEDES-BENZGLC','ZGLC300E4MATIC']),true);assert.equal(cover(name,['Mercedes-Ben','enz GLC300','C300 e 4MATIC']),true);
  for(const parts of [['MERCEDES-BENZ','GLC300E4MATIC'],['MERCEDES-BENZGLC','ZGLC300E4MA11'],['MERCEDES-BENZGLC'],['ERCEDES-BENZGLC','ZGLC300E4MATIC'],['MERCEDES-BENZGLC',''],['MERCEDES-BENZ','4MATIC']])assert.equal(cover(name,parts),false,parts.join('|'));
});

test('cells corrected often are read first and need two equal renderings',async t=>{
  const stats={modern:{seats:{direct:3,retry:0,missing:0,corrected:3},spec:{direct:3,retry:0,missing:0,corrected:2}}};
  assert.deepEqual(uncertain('modern',stats),['seatingCapacity','specManagementNumber']);
  for(const bad of [['unknown',stats],['legacy',stats],['modern',{modern:{seats:{direct:4,retry:0,missing:0,corrected:0}}}],['modern',{modern:{seats:{direct:0,retry:0,missing:0,corrected:4}}}],['modern',null]])assert.deepEqual(uncertain(...bad),[]);
  const old=[globalThis.createImageBitmap,globalThis.document],ctx={drawImage(...a){ctx.at=a[2];},fillRect(){}};
  globalThis.createImageBitmap=async()=>({width:900,height:400,close(){}});globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{[globalThis.createImageBitmap,globalThis.document]=old;});
  const boxes={width:900,height:400,cells:{grossWeightKg:[10,10,80,40],seatingCapacity:[10,90,80,40]}},values={grossWeightKg:1975,seatingCapacity:5};
  const run=async(lines,first)=>{const order=[];const r=await check({},boxes,values,()=>true,{read:async()=>{order.push(ctx.at);const text=lines[ctx.at].shift();return text?{text,confidence:.99,minConfidence:.99,scores:[...text].map(()=>.99)}:null;}},{first});return [r,order];};
  assert.deepEqual(await run({10:['1975 kg'],90:['5명']},[]),[{grossWeightKg:'agree',seatingCapacity:'agree'},[10,90]]);
  assert.deepEqual(await run({10:['1975 kg'],90:['5명','5명']},['seatingCapacity']),[{seatingCapacity:'agree',grossWeightKg:'agree'},[90,90,10]]);
  assert.equal((await run({10:['1975 kg'],90:['5명',null]},['seatingCapacity']))[0].seatingCapacity,'');
});

test('two photographs of one car complete a pair of readers, never two looks by one',async()=>{
  let now=0;const ids={vin:KM,plate:'12가3456'},L=()=>createLedger(()=>now),v={seatingCapacity:5};
  let l=L();
  assert.deepEqual(await l.compare('u',ids,v,{seatingCapacity:'agree'}),{support:[],clash:[]});
  assert.deepEqual(await l.compare('u',ids,v,{}),{support:['seatingCapacity'],clash:[]},'Both readers agreed on the earlier photo');
  l=L();await l.compare('u',ids,v,{});assert.deepEqual(await l.compare('u',ids,v,{}),{support:[],clash:[]},'The same reader twice proves nothing');
  l=L();await l.compare('u',ids,v,{},['seatingCapacity']);assert.deepEqual((await l.compare('u',ids,v,{})).support,['seatingCapacity'],'Device first, service second');
  l=L();await l.compare('u',ids,v,{});assert.deepEqual((await l.compare('u',ids,v,{},['seatingCapacity'])).support,['seatingCapacity']);
  l=L();await l.compare('u',ids,v,{},['seatingCapacity']);assert.deepEqual((await l.compare('u',ids,v,{},['seatingCapacity'])).support,[]);
  // A different value, car, user or an expired photo supports nothing.
  l=L();await l.compare('u',ids,{seatingCapacity:6},{});assert.deepEqual((await l.compare('u',ids,v,{},['seatingCapacity'])).support,[]);
  for(const other of [{...ids,vin:KN},{...ids,plate:'12가3457'},{...ids,vin:''},{...ids,plate:''}]){l=L();await l.compare('u',ids,v,{seatingCapacity:'agree'});assert.deepEqual(await l.compare('u',other,v,{}),{support:[],clash:[]});}
  l=L();await l.compare('u',ids,v,{seatingCapacity:'agree'});assert.deepEqual((await l.compare('other',ids,v,{})).support,[]);assert.deepEqual((await l.compare('u',ids,v,{})).support,[],'A user change clears it');
  l=L();await l.compare('u',ids,v,{seatingCapacity:'agree'});now+=30*60*1000;assert.deepEqual((await l.compare('u',ids,v,{})).support,[]);
  l=L();await l.compare('u',ids,v,{seatingCapacity:'agree'});l.clear();assert.deepEqual((await l.compare('u',ids,v,{})).support,[]);
  // Both readers wrong on one photo is caught when another photo disagrees.
  l=L();await l.compare('u',ids,{seatingCapacity:6},{seatingCapacity:'agree'});
  for(let i=0;i<3;i++)assert.deepEqual(await l.compare('u',ids,v,{seatingCapacity:'agree'}),{support:[],clash:['seatingCapacity']});
  // A clear contradiction on this photo is not repaired by an earlier one.
  l=L();await l.compare('u',ids,v,{seatingCapacity:'agree'});assert.deepEqual(await l.compare('u',ids,v,{seatingCapacity:'differ'}),{support:[],clash:[]});
  assert.deepEqual(await l.compare('u',ids,{},{}),{support:[],clash:[]},'An empty cell stays empty');
});

test('missing cells are named with their place and numbers are never invented',()=>{
  const all={plate:'12가3456',vin:KM,model:'GV70',registrationFormat:'JK1',modelYear:'2022',firstRegistrationDate:'2022-01-02'};
  assert.equal(missingTop(all),'');assert.match(missingTop({...all,plate:''}),/^읽지 못한 항목: 차량번호\(왼쪽 위 칸\)\. 그 칸이 선명하게/);
  assert.match(missingTop({...all,vin:'',registrationFormat:null}),/차대번호\(차명 아래 칸\), 형식\./);
  assert.equal(missingTop({...all,modelYear:'',manufactureYearMonth:'2022-01'}),'');assert.match(missingTop({}),/차량번호.*차대번호.*차명.*형식.*연월.*최초등록일/);
});

test('a name and a type code of two families never support each other and are asked about',()=>{
  const clash=[['그랜저(GRANDEUR)','DN8N-J35'],['쏘나타(SONATA)','GN7BDC-T-P'],['그랜저 LPi','DN8N-J35'],['모닝(MORNING)','TAM-B10-2'],['GV70','JX7BDLC-0G3A'],
    ['그랜저(GRANDEUR)','JA51BA1-S'],['카운티(COUNTY)','DN8N-J35'],['포터Ⅱ(PORTERⅡ)','PU18H3D-5'],['봉고Ⅲ 1톤','HR-E6S7D-1']];
  for(const [model,registrationFormat] of clash)for(const vin of [KM,KN,'']){
    assert.equal(nameClash({model,registrationFormat}),true,model+' '+registrationFormat);assert.equal(nameEvidence({model,registrationFormat},vin),false,model+' '+registrationFormat);}
  assert.equal(nameClash({model:'GV70',manufacturer:'현대',registrationFormat:'DN8N-J35'}),true,'A maker that lists no such name does not hide it');
  for(const [model,registrationFormat] of [['그랜저(GRANDEUR)','GN7BDC-T-P'],['그랜저 LPi','HGNB2-P'],['그랜저(GRANDEUR)','ZZ9'],['카니발 하이리무진','YPHBA8C-S'],['투싼 하이브리드','NX4H-G5S'],
    ['그랜드스타렉스','TQ-3JC4A8-1'],['카운티(COUNTY)','HD25-CTY1'],['쏠라티(SOLATI)','EU-H350-15'],['BMW 520d xDrive','JC51'],['Mercedes-Benz E250','213045'],['그랜저(GRANDEUR)',''],['','DN8N-J35']])
    assert.equal(nameClash({model,registrationFormat}),false,model+' '+registrationFormat);
});

test('a lost bracket is asked about and history without marks does not confirm it',()=>{
  const code='A01-1-00012-0071-1220',vin='KMFWB81EBNU654321',name='쏠라티(SOLATI)',format='EU-H350-15';
  const car=(i,printed=name)=>({id:'s'+i,plate:'12가'+(1000+i),vin:'KMFWB81EBNU'+(100000+i),registrationFormat:format,registrationEvidence:{name:printed,format,specManagementNumber:code,reviewed:true}});
  const cars=Array.from({length:4},(_,i)=>car(i)),read=(model,list=cars)=>typeEvidence({model,registrationFormat:format,specManagementNumber:code,vin,plate:'34나5678'},list);
  assert.equal(read(name).known.model,true);assert.equal(read('쏠라티 (SOLATI)').known.model,true,'Spaces carry no value');
  for(const model of ['쏠라티(SOLATI','쏠라티SOLATI)','쏠라티SOLATI','쏠라티-(SOLATI)'])assert.equal(read(model).known.model,undefined,model);
  assert.equal(read(name,[...cars,car(9,'쏠라티(SOLATI')]).known.model,undefined,'Differently spelled records confirm no spelling');
  for(const data of [{model:'쏠라티(SOLATI'},{model:'쏠라티SOLATI)'},{model:'쏠라티（SOLATI'},{model:')쏠라티('},{registrationFormat:'AB(1'},{fuelType:'휘발유(무연'}])assert.equal(doubts(data).length,1,JSON.stringify(data));
  for(const model of [name,'쏠라티（SOLATI)','GV70','A(B)(C)'])assert.deepEqual(doubts({model}),[],model);
});

test('a rare gap between a year and the first registration is asked about, whoever read it',()=>{
  const first='2019-08-20',import_='WBAJC5104EG123456',long=(d,ids)=>doubts(d,ids).filter(t=>/간격/.test(t)).length;
  for(const vin of [import_,'',KM]){
    assert.equal(long({manufactureYearMonth:'2014-07',firstRegistrationDate:first},{vin}),1);assert.equal(long({modelYear:'2014',firstRegistrationDate:first},{vin}),1);
    for(const d of [{manufactureYearMonth:'2019-07'},{manufactureYearMonth:'2018-03'},{modelYear:'2018'},{modelYear:'2020'}])assert.equal(long({...d,firstRegistrationDate:first},{vin}),0,JSON.stringify(d));
  }
  assert.equal(long({manufactureYearMonth:'2018-02',firstRegistrationDate:first}),1);assert.equal(long({manufactureYearMonth:'2014-07'}),0);
  // No device, or one that failed: an import's tenth VIN character is no fact.
  const ask=(d,vin,again)=>unsupported({firstRegistrationDate:first,...d},{vin,again}).length;
  for(const again of [undefined,{},{modelYear:'',manufactureYearMonth:''}]){
    assert.equal(ask({modelYear:'2018'},'WBAJC5109JG123456',again),1,'J would mean 2018');assert.equal(ask({manufactureYearMonth:'2018-11'},import_,again),1);
    assert.equal(ask({manufactureYearMonth:'2019-07'},import_,again),0,'Both printed years agree');assert.equal(ask({modelYear:'2018'},'KMHL341ABJU123456',again),0,'A Korean VIN does settle it');
  }
  assert.equal(ask({manufactureYearMonth:'2018-11'},import_,{manufactureYearMonth:'agree'}),0);
  const data=Object.freeze({manufactureYearMonth:'2014-07',firstRegistrationDate:first});doubts(data);unsupported(data);assert.equal(data.manufactureYearMonth,'2014-07','No date is corrected');
});

test('agreement put together from several photos is remembered like one photo',async()=>{
  let now=0;const minute=60000,ids={vin:KM,plate:'12가3456'},L=()=>createLedger(()=>now),v=n=>({seatingCapacity:n}),both={seatingCapacity:'agree'},device=['seatingCapacity'],none={support:[],clash:[]},held={support:[],clash:device};
  for(const order of [[{},[]],[{},device]].flatMap((a,i,all)=>[[a,all[1-i]]])){
    const l=L();assert.deepEqual(await l.compare('u',ids,v(5),...order[0]),none);assert.deepEqual((await l.compare('u',ids,v(5),...order[1])).support,device);
    for(let i=0;i<3;i++)assert.deepEqual(await l.compare('u',ids,v(6),both),held);
    assert.deepEqual(await l.compare('u',ids,v(5),{}),held,'The first value does not win either');
  }
  const settled=async()=>{const l=L();await l.compare('u',ids,v(5),{});await l.compare('u',ids,v(5),{},device);return l;};
  let l=await settled();assert.deepEqual(await l.compare('u',ids,v(6),{}),held);l=await settled();assert.deepEqual(await l.compare('u',ids,v(6),{},device),held);
  // Two single readings of different values have not settled anything.
  l=L();await l.compare('u',ids,v(5),{});assert.deepEqual(await l.compare('u',ids,v(6),{},device),none);
  // Sign-out and another user forget it, also while a photo is being read.
  l=await settled();l.clear();assert.deepEqual(await l.compare('u',ids,v(6),both),none);
  l=await settled();await l.compare('other',ids,v(5),{});assert.deepEqual(await l.compare('u',ids,v(6),both),none);
  l=L();const late=l.compare('u',ids,v(5),both);l.clear();assert.deepEqual(await late,none);assert.deepEqual(await l.compare('u',ids,v(5),{}),none,'The late photo left nothing');
  l=L();const again=l.compare('u',ids,v(5),both);l.clear();const next=l.compare('u',ids,v(6),{});await again;await next;assert.deepEqual(await l.compare('u',ids,v(5),{}),none,'Signing in again does not revive it');
  // Thirty minutes count from each reading, not from the last photo.
  l=L();await l.compare('u',ids,v(5),{});now+=20*minute;assert.deepEqual(await l.compare('u',ids,{model:'GV70'},{}),none);now+=10*minute;assert.deepEqual(await l.compare('u',ids,v(5),{},device),none);
  l=await settled();now+=30*minute-1;assert.deepEqual(await l.compare('u',ids,v(6),both),held);now+=30*minute-1;assert.deepEqual(await l.compare('u',ids,v(6),both),held,'A conflict stays while the car is photographed');
  now+=30*minute;assert.deepEqual(await l.compare('u',ids,v(6),both),none);
  l=await settled();now-=minute;assert.deepEqual(await l.compare('u',ids,v(6),both),none,'A clock set back expires it');
});
