'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {webcrypto}=require('node:crypto');
const vm=require('node:vm');

// A new browser global for each test. No network, photos, real identities or
// production clock are needed to reproduce a tab switch or a delayed digest.
function browser({checker=true,crypto=webcrypto}={}){
  let now=1_000_000;
  const tab={addEventListener(){},crypto,TextEncoder,Date:class extends Date{
    static now(){return now;}
  }};
  tab.window=tab;
  vm.createContext(tab);
  for(const name of ['registration-crop','registration-catalog']){
    if(name==='registration-crop'&&!checker)continue;
    const file=require.resolve('../assets/'+name+'.js');
    vm.runInContext(readFileSync(file,'utf8'),tab,{filename:name+'.js'});
  }
  return {...tab.SnoteRegistrationCatalog,advance:ms=>{now+=ms;}};
}
const printed={model:'연습차 LX',registrationFormat:'TST-A1'};
const pair={seatingCapacity:5,specManagementNumber:'012-2-00000-0000-1100'};
const plate=n=>'가상00공'+String(n).padStart(4,'0');
// Synthetic VINs in a fictitious manufacturer namespace. Keep check
// characters, serials and option positions independent of one another.
function vin(n,descriptor='ABCDE',yearPlant='PA',maker='ZZZ'){
  const body=maker+descriptor+'0'+yearPlant+String(n).padStart(6,'0');
  const weights=[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
  const values='0123456789ABCDEFGHJKLMNPRSTUVWXYZ',digits='012345678912345678123457923456789';
  let sum=0;
  for(let i=0;i<body.length;i++)sum+=weights[i]*Number(digits[values.indexOf(body[i])]);
  return body.slice(0,8)+'0123456789X'[sum%11]+body.slice(9);
}
const query={...printed,plate:plate(990),vin:vin(990)};
function car(n,descriptor='ABCDE',grade='표준'){
  return {id:'sample-'+n,vin:vin(n,descriptor),plate:plate(n),
    make:'연습용',group:'연습차',generation:'1세대',grade,registrationFormat:printed.registrationFormat,
    registrationEvidence:{reviewed:true,name:printed.model,format:printed.registrationFormat,...pair}};
}
const cohort=()=>Array.from({length:5},(_,i)=>car(i+1));
const live=()=>true;
const missing={...query,vin:''};
const drop=(s,index)=>s.slice(0,index)+s.slice(index+1);
const twice=value=>[value,value];

test('only missing specs from the same vehicle and printed variant are eligible',async()=>{
  const history=browser().photoHistory();
  const input=Object.freeze({...query,...pair});
  await history.compare('user-A',input,[],live);
  for(const change of [{vin:vin(991)},{plate:plate(991)},{model:printed.model+' EV'},
    {registrationFormat:'TST-A2'},{plate:''},{vin:''},{registrationFormat:''},{model:''}]){
    const result=await history.compare('user-A',{...query,...change},[],live);
    assert.ok(!result?.fill);
  }
  const prior=await history.compare('user-A',{...query,seatingCapacity:pair.seatingCapacity},[],live);
  assert.deepEqual({...prior.fill},{specManagementNumber:pair.specManagementNumber});
  assert.ok(![query.plate,query.vin].some(id=>JSON.stringify(prior).includes(id)));
  assert.equal(input.seatingCapacity,pair.seatingCapacity);
});

test('discarding a restored suggestion removes the old photo, including on a third scan',async()=>{
  const history=browser().photoHistory();
  await history.compare('A',{...query,...pair},[],live);
  const suggestion=await history.compare('A',query,[],live);
  assert.deepEqual({...suggestion.fill},pair);
  assert.equal(typeof suggestion.forget,'function');
  suggestion.forget();
  assert.ok(!(await history.compare('A',query,[],live))?.fill);
});

test('a conflicting value or a different vehicle with either same identifier vetoes reuse',async()=>{
  for(const change of [{seatingCapacity:7},{specManagementNumber:'012-2-00000-0000-1101'}]){
    const history=browser().photoHistory();
    await history.compare('A',{...query,...pair},[],live);
    assert.ok(!(await history.compare('A',{...query,...change},[],live))?.fill);
    assert.ok(!(await history.compare('A',query,[],live))?.fill);
  }
  for(const change of [{plate:plate(991)},{vin:vin(991)},{registrationFormat:'TST-B1'}]){
    const history=browser().photoHistory();
    await history.compare('A',{...query,...pair},[],live);
    assert.ok(!(await history.compare('A',query,[{...car(990),...change}],live))?.fill);
    assert.ok(!(await history.compare('A',query,[],live))?.fill);
  }
});

test('tab reset, scope changes, timeout and clock rollback invalidate earlier readings',async()=>{
  for(const action of ['reset','user','time','rollback']){
    const {photoHistory,advance}=browser(),history=photoHistory();
    await history.compare('A',{...query,...pair},[],live);
    if(action==='reset')history.reset();
    if(action==='user')assert.ok(!(await history.compare('B',query,[],live))?.fill);
    if(action==='time')advance(30*60*1000);
    if(action==='rollback')advance(-1);
    assert.ok(!(await history.compare('A',query,[],live))?.fill,action);
  }
});

test('a digest completing after cancellation or reset cannot repopulate the tab',async()=>{
  for(const change of ['cancel','reset']){
    let release,active=true;
    const gate=new Promise(resolve=>{release=resolve;});
    const crypto={subtle:{async digest(...args){await gate;return webcrypto.subtle.digest(...args);}}};
    const history=browser({crypto}).photoHistory();
    const pending=history.compare('A',{...query,...pair},[],()=>active);
    if(change==='cancel')active=false;
    else history.reset();
    release();
    assert.ok(!(await pending)?.forget);
    assert.ok(!(await history.compare('A',query,[],live))?.fill);
  }
});

for(const flags of [{reviewed:false},{assisted:true},{restoredVin:true},{recheckSeat:true},{conflicts:['vin']}]){
  test('photo history excludes '+Object.keys(flags)[0]+' on both sides of the comparison',async()=>{
    const history=browser().photoHistory();
    await history.compare('A',{...query,...pair,...flags},[],live);
    assert.ok(!(await history.compare('A',query,[],live))?.fill,'a flagged scan was cached');
    const saved=car(990);
    assert.deepEqual({...(await history.compare('A',query,[saved],live)).fill},pair);
    Object.assign(saved.registrationEvidence,flags);
    assert.ok(!(await history.compare('A',query,[saved],live))?.fill,'a flagged saved row was used');
    await history.compare('A',{...query,...pair},[],live);
    assert.ok(!(await history.compare('A',{...query,...flags},[],live))?.fill,'a flagged draft was filled');
  });
}

test('pattern positions use five different vehicles per option and exclude check digits and serials',()=>{
  const {vinPattern}=browser();
  const first=cohort(),second=first.map((_,i)=>car(10+i,'ABCDF','장거리'));
  const votes=[...first,...second];
  assert.deepEqual([...vinPattern(query,votes).positions],[8]);
  assert.deepEqual([...vinPattern(query,votes.slice(1)).positions],[]);
  assert.deepEqual([...vinPattern(query,[...votes.slice(1),{...first[1],id:'copy'}]).positions],[]);
  assert.deepEqual([...vinPattern(query,first).positions],[]);
  assert.equal(vinPattern(query,[...first,car(990)]).count,5);
  for(const replacement of [vin(5,'ABCDE','PB'),vin(5,'ABCDE','RA'),vin(5,'ABCDE','PA','YYY')]){
    const modified=cohort();
    modified[4].vin=replacement;
    assert.ok(vinPattern(query,modified).count<5);
  }
});

test('an unambiguous descriptor requires independent support and a validated check character',()=>{
  const {crossCheck,vinPattern}=browser(),rows=cohort(),part=drop(query.vin,5);
  const restored=vinPattern(missing,rows,twice(part));
  assert.ok(restored.vin===query.vin);
  assert.ok(crossCheck(missing,rows,twice(part)).fill.vin===query.vin);
  for(const wrong of [rows.slice(1),[...rows.slice(1),rows[2]],[...rows,car(9,'ABPDE')],
    [...rows,car(990)],[...rows,{...car(12),plate:query.plate}],
    [...rows,{...car(10),generation:'2세대'}]]){
    assert.ok(!vinPattern(missing,wrong,twice(part)).vin);
  }
  const badDigit=part.slice(0,7)+(part[7]==='0'?'1':'0')+part.slice(8);
  for(const fragments of [[part],twice(badDigit),[part,drop(query.vin,6)]]){
    assert.ok(!crossCheck(missing,rows,fragments).fill.vin);
  }
  assert.ok(!browser({checker:false}).crossCheck(missing,rows,twice(part)).fill.vin);
});

test('a missing ninth character cannot masquerade as a missing descriptor',()=>{
  const {vinPattern,crossCheck}=browser(),rows=cohort();
  const droppedCheck=twice(drop(query.vin,8));
  assert.ok(!vinPattern(missing,rows,droppedCheck).vin);
  assert.ok(!crossCheck(missing,rows,droppedCheck).fill.vin);
  const noCheck=query.vin.slice(0,8)+'R'+query.vin.slice(9);
  assert.ok(!crossCheck(missing,rows,twice(drop(noCheck,5))).fill.vin);
});

test('conflicts and inferred identities never supply a direct match or the fifth vote',()=>{
  const {crossCheck,vinPattern}=browser();
  for(const flags of [{reviewed:false},{assisted:true},{restoredVin:true},{recheckSeat:true},{conflicts:['vin']}]){
    const rows=cohort(),row=rows[0];
    Object.assign(row.registrationEvidence,flags);
    assert.ok(!crossCheck({vin:row.vin},rows).fill.model);
    assert.ok(!crossCheck({vin:query.vin,model:query.model},rows).fill.registrationFormat);
    assert.ok(!vinPattern(missing,rows,twice(drop(query.vin,5))).vin);
    assert.ok(!crossCheck({...missing,...flags},cohort(),twice(drop(query.vin,5))).fill.vin);
  }
});

test('forget also vetoes a discarded suggestion that came only from a saved row',async()=>{
  const history=browser().photoHistory(),records=[car(990)];
  const previous=await history.compare('A',query,records,live);
  assert.deepEqual({...previous.fill},pair);
  previous.forget();
  assert.ok(!(await history.compare('A',query,records,live))?.fill);
  assert.ok(!(await history.compare('A',{...query,seatingCapacity:5},records,live))?.fill);
});

test('a JSON boolean, array or exponent must not be coerced to a seat count',async()=>{
  const {photoHistory}=browser();
  for(const seatingCapacity of [true,[5],{},'1e1','0xA',5.5,-1,0,61]){
    const history=photoHistory(),saved=car(990);
    await history.compare('A',{...query,...pair,seatingCapacity},[],live);
    assert.ok(!(await history.compare('A',query,[],live))?.fill);
    saved.registrationEvidence.seatingCapacity=seatingCapacity;
    assert.ok(!(await history.compare('A',query,[saved],live))?.fill);
  }
  const history=photoHistory();
  await history.compare('A',{...query,...pair,seatingCapacity:'5'},[],live);
  assert.deepEqual({...(await history.compare('A',query,[],live)).fill},pair);
});

test('an intact descriptor rules out reconstruction even if its last digit also fits the checksum',()=>{
  const {vinPattern}=browser(),descriptor='ABCD5';
  const records=cohort().map((_,i)=>car(i+1,descriptor));
  const ambiguous=Array.from({length:30},(_,n)=>vin(900+n,descriptor)).find(v=>v[8]===v[7]);
  assert.ok(ambiguous);
  assert.ok(!vinPattern(missing,records,twice(drop(ambiguous,8))).vin);
});

test('history access is scoped to the active operator and does not expose unrelated record fields',()=>{
  const source=readFileSync(require.resolve('../snote-app-core.js'),'utf8');
  const start=source.indexOf('function snoteRegistrationHistory()');
  const end=source.indexOf('function snoteRegistrationPattern(',start);
  assert.ok(start>=0&&end>start);
  const visible={...car(1),company_id:'A',notes:'unused'};
  Object.assign(visible.registrationEvidence,{reviewed:false,unrelated:'unused'});
  const ctx={company_id:'A',key:'active',canWrite:true};
  const env={window:{snoteVehicleTaxonomyBridge:{context:()=>ctx,hasSession:()=>true}},
    currentUser:{role:'dealer'},canManageCar:row=>row.id!==car(3).id,
    cars:[visible,{...car(2),company_id:'B'},{...car(3),company_id:'A'},
      {...car(4),companyId:'B'},{...car(5),ownerId:'someone-else'}, {...car(6),id:'sc:foreign'}]};
  vm.runInNewContext(source.slice(start,end),env);
  const scoped=env.snoteRegistrationHistory();
  assert.equal(scoped.key,ctx.key);
  assert.equal(scoped.records.length,1);
  const [sample]=scoped.records;
  assert.equal(sample.id,visible.id);
  assert.equal(sample.registrationEvidence.reviewed,false);
  assert.ok(!JSON.stringify(scoped.records).includes('unused'));
  ctx.canWrite=false;
  assert.equal(env.snoteRegistrationHistory(),null);
  ctx.canWrite=true;
  env.currentUser.role='guest';
  assert.equal(env.snoteRegistrationHistory(),null);
});
test('a missing seat can use five independently reviewed cars with matching specs and never votes twice',async()=>{
  const history=browser().photoHistory();
  const specs={engineType:'TST',grossWeightKg:1850,specManagementNumber:pair.specManagementNumber};
  const typed={...query,...specs};
  const rows=cohort();
  rows.forEach(row=>Object.assign(row.registrationEvidence,{reviewed:true,...specs}));
  const compare=(records,input=typed)=>history.compare('owner',input,records,live);
  assert.equal(await compare(rows.slice(0,4)),undefined);
  assert.equal(await compare([...rows.slice(0,4),...rows.slice(0,4)]),undefined);
  for(const patch of [{reviewed:false},{reviewed:undefined},{assisted:true},{seatingCapacity:7},
    {grossWeightKg:1800},{engineType:'OTHER'},{format:'TST-A2'},{conflicts:['seatingCapacity']}]){
    const copy=JSON.parse(JSON.stringify(rows));
    Object.assign(copy[0].registrationEvidence,patch);
    assert.equal(await compare(copy),undefined);
  }
  assert.equal(await compare(rows,{...typed,grossWeightKg:null}),undefined);
  assert.equal(await compare(rows,{...typed,vin:vin(999,'ABCDF')}),undefined);
  const result=await compare(rows);
  assert.deepEqual({...result.fill},{seatingCapacity:5});
  assert.match(result.source,/5대/);
  result.forget();
  assert.equal(await compare(rows),undefined);
});

test('legacy rows without explicit review cannot supply a spec, a title or a fifth VIN vote',async()=>{
  const {photoHistory,crossCheck,vinPattern}=browser();
  for(const reviewed of [undefined,null,'true',1]){
    const rows=cohort(),row=rows[0],saved=car(990);
    for(const item of [row,saved])item.registrationEvidence.reviewed=reviewed;
    assert.ok(!(await photoHistory().compare('A',query,[saved],live))?.fill);
    assert.ok(!crossCheck({vin:row.vin},rows).fill.model);
    assert.ok(!crossCheck({vin:query.vin,model:query.model},rows).fill.registrationFormat);
    assert.ok(!vinPattern(missing,rows,twice(drop(query.vin,5))).vin);
    assert.ok(crossCheck({vin:row.vin,plate:query.plate},rows).blocked);
  }
});
