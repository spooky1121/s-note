'use strict';
// Pure rules with invented values, plus the picture loop with a fake reader.
const test=require('node:test'),assert=require('node:assert/strict');
const {judge,value,check,fill}=require('../assets/registration-second-read.js');
const {unproven}=require('../assets/registration-comparison.js');

test('agreement is the same complete value; a cut or shortened line says nothing',()=>{
  const yes=[['seatingCapacity',11,'11 명'],['grossWeightKg',2985,'2,985 kg'],['grossWeightKg',2985,'총중량 2985k9'],['displacementCc',1995,'1995 c'],
    ['specManagementNumber','A01-2-00012-0071-1220',': A01–2–00012–0071–1220'],['registrationFormat','213 048','213048'],['fuelType','휘발유(무연)','연료의 종류 휘발유(무연)'],
    ['firstRegistrationDate','2022-07-14','최초등록일2022년 7월14일'],['modelYear','2022','2022'],['model','GV70','차명 GV70']];
  for(const [k,v,t] of yes)assert.equal(judge(k,v,t),'agree',k+t);
  const no=[['seatingCapacity',11,'1명'],['seatingCapacity',5,'6명'],['grossWeightKg',2985,'2935 kg'],['registrationFormat','JX7BDLC-OG3A','JX7BDLC-0G3A'],
    ['specManagementNumber','A01-2-00012-0001-0025','A01-2-00012-0001-0023'],['fuelType','전기','휘발유'],['firstRegistrationDate','2022-07-14','2022년07월11일'],['modelYear','2027','2022']];
  for(const [k,v,t] of no)assert.equal(judge(k,v,t),'differ',k+t);
  for(const [k,v,t] of [['grossWeightKg',2985,'2985'],['grossWeightKg',2985,'2985 mm'],['specManagementNumber','A01-2-00012-0071-1220','A01-2-0012-0071-120'],
    ['fuelType','하이브리드(휘발유+전기)','하이브리드(휘발유+전기'],['seatingCapacity',5,''],['seatingCapacity',5,null],['firstRegistrationDate','2022-07-14','2022년07월']])assert.equal(judge(k,v,t),'',k+t);
});

test('an empty cell accepts only a complete value with its own unit',()=>{
  for(const [k,t,v] of [['grossWeightKg','1975 kg',1975],['maxPayloadKg','| 0 kg |',0],['displacementCc','1,995 cc',1995],['seatingCapacity','7명',7],['fuelType','경유','경유'],
    ['specManagementNumber','. A01-2-00012-0071-1220','A01-2-00012-0071-1220']])assert.equal(value(k,t),v);
  for(const [k,t] of [['grossWeightKg','1975'],['grossWeightKg','1975 cc'],['grossWeightKg','12 kg'],['seatingCapacity','0명'],['seatingCapacity','75명'],['displacementCc','236 Ah'],
    ['fuelType','휘발'],['specManagementNumber','A01-2-00012-00/1-1220'],['specManagementNumber','A01-2-OO012-0071-1220'],['registrationFormat','A22-B7'],['model','GV70']])assert.equal(value(k,t),null,t);
});

function screen(t){
  const old=[globalThis.createImageBitmap,globalThis.document];
  const ctx={drawImage(){},fillRect(){},getImageData:(x,y,w,h)=>{const data=new Uint8ClampedArray(w*h*4).fill(255);
    for(let r=Math.floor(h*.2);r<h*.8;r++)for(let c=8;c<60&&c<w;c+=2)data.fill(0,(r*w+c)*4,(r*w+c)*4+3);return {data};}};
  globalThis.createImageBitmap=async()=>({width:900,height:400,close(){}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{[globalThis.createImageBitmap,globalThis.document]=old;});
}
const line=(text,c=.99)=>({text,confidence:c,minConfidence:c,scores:[...text].map(()=>c)});
const boxes={width:900,height:400,cells:{seatingCapacity:[10,10,80,40]},blanks:{grossWeightKg:[200,10,300,40]}};

test('the picture loop: contradiction needs a clear line, a fill needs two equal lines',async t=>{
  screen(t);
  const run=(lines,live)=>{let i=0;return check({},boxes,{seatingCapacity:5},live,{read:async()=>lines[i++]??null});};
  assert.deepEqual(await run([line('5명')]),{seatingCapacity:'agree'});
  assert.deepEqual(await run([line('5명',.5),null]),{seatingCapacity:'agree'},'Faint but identical');
  assert.deepEqual(await run([line('6명')]),{seatingCapacity:'differ'});
  assert.deepEqual(await run([line('6명',.5),null]),{seatingCapacity:''},'A faint contradiction is inconclusive');
  assert.deepEqual(await run([line('5명',.5),line('6명')]),{seatingCapacity:'differ'},'Any clear contradiction wins');
  assert.deepEqual(await run([line('5명')],()=>false),{});
  const put=lines=>{let i=0;return fill({},boxes,()=>true,{read:async()=>lines[i++]??null});};
  assert.deepEqual(await put([line('1975 kg'),line('1975kg')]),{grossWeightKg:1975});
  for(const lines of [[line('1975 kg'),line('1976 kg')],[line('1975 kg')],[line('1975'),line('1975')],[]])assert.deepEqual(await put(lines),{});
});

test('a missing reader, a different picture or a bad box confirms nothing',async t=>{
  screen(t);const reader={read:async()=>line('5명')};
  assert.deepEqual(await check({},boxes,{seatingCapacity:5},()=>true,null),{});assert.deepEqual(await fill({},boxes,()=>true,null),{});
  assert.deepEqual(await check({},{...boxes,width:901},{seatingCapacity:5},()=>true,reader),{});
  for(const box of [[10,10,8000,40],[-1,10,80,40],[10,10,80,4],'x'])assert.deepEqual(await check({},{...boxes,cells:{seatingCapacity:box}},{seatingCapacity:5},()=>true,reader),{});
  assert.deepEqual(await check({},boxes,{seatingCapacity:5},()=>true,{read:async()=>{throw Error('load');}}),{});
});

test('a value needs one more support; otherwise it is listed, never changed',()=>{
  const data=Object.freeze({vehicleType:'중형 승용',model:'가상',registrationFormat:'A22-B7',specManagementNumber:'A01-2-00012-0071-1220',seatingCapacity:5,
    grossWeightKg:1975,maxPayloadKg:0,displacementCc:1995,fuelType:'휘발유',modelYear:'2022',firstRegistrationDate:'2022-07-14'});
  const all={model:'agree',registrationFormat:'agree',specManagementNumber:'agree',seatingCapacity:'agree',grossWeightKg:'agree',displacementCc:'agree',fuelType:'agree'};
  assert.deepEqual(unproven(data,undefined),{differ:[],open:[]},'An older server answer keeps its old rules');
  assert.deepEqual(unproven(data,{again:all}),{differ:[],open:[]});
  assert.equal(unproven(data,{again:{}}).open.length,7,'Zero payload of a passenger car needs nothing');
  assert(unproven({...data,vehicleType:'소형 화물',maxPayloadKg:800},{again:all}).open.includes('maxPayloadKg'));
  assert.deepEqual(unproven(data,{again:{...all,seatingCapacity:'differ'}}),{differ:['seatingCapacity'],open:[]});
  assert.deepEqual(unproven(data,{again:{}},{known:{model:true,registrationFormat:true,seatingCapacity:true,grossWeightKg:true,displacementCc:true,fuelType:true},codeSeen:true}).open,[]);
  assert.deepEqual(unproven(data,{again:{...all,seatingCapacity:'differ'}},{known:{seatingCapacity:true}}).differ,['seatingCapacity'],'History never hides a clear contradiction');
  assert.deepEqual(unproven(data,{again:{...all,firstRegistrationDate:'differ',modelYear:'differ'}}).differ,['modelYear','firstRegistrationDate']);
  assert.deepEqual(unproven(data,{again:{...all,modelYear:'differ'}},{},{vin:'KMHYC81KBNU654321'}).differ,[],'The VIN supports 2022');
});
