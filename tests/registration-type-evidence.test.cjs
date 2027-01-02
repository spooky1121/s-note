'use strict';
// Invented vehicles only. Pure comparison, no storage or network.
const test=require('node:test'),assert=require('node:assert/strict');
const {typeEvidence}=require('../assets/registration-catalog.js');
const {unsupported,unproven}=require('../assets/registration-comparison.js');
const code='A01-1-00012-0071-1220',name='가상 승합',format='US4-J35D';
const saved=(i,patch={},car={})=>({id:'c'+i,plate:'12가'+(1000+i),vin:'KMHYC81KBNU'+(100000+i),registrationFormat:format,
  registrationEvidence:{name,format,engineType:'D4HB',specManagementNumber:code,seatingCapacity:11,maxPayloadKg:0,displacementCc:2199,
    grossWeightKg:2985,fuel:'경유',reviewed:true,...patch},...car});
const fleet=(n,patch)=>Array.from({length:n},(_,i)=>saved(i,patch));
const scan={model:name,registrationFormat:format,engineType:'D4HB',specManagementNumber:code,seatingCapacity:11,maxPayloadKg:0,displacementCc:2199,
  grossWeightKg:2985,fuelType:'경유',vin:'KMHYC81KBNU654321',plate:'34나5678'};
const empty={fill:{},replace:{},dispute:[]},part=({fill,replace,dispute})=>({fill,replace,dispute});
const less=(...keys)=>Object.fromEntries(Object.entries(scan).filter(([k])=>!keys.includes(k)));

test('three confirmed vehicles of one approval may suggest blanks; two may not',()=>{
  const input=less('seatingCapacity','grossWeightKg','fuelType','registrationFormat');
  assert.deepEqual(part(typeEvidence(input,fleet(3))),{...empty,fill:{seatingCapacity:11,grossWeightKg:2985,fuelType:'경유',registrationFormat:format}});
  assert.deepEqual(part(typeEvidence(input,fleet(2))),empty);
  assert.deepEqual(part(typeEvidence(scan,fleet(5))),empty);
});

test('disagreement, withdrawal and deletion stop a suggestion at once',()=>{
  const input=less('seatingCapacity'),cars=fleet(3);
  assert.equal(typeEvidence(input,cars).fill.seatingCapacity,11);
  assert.deepEqual(typeEvidence(input,[...cars,saved(9,{seatingCapacity:9})]).fill,{});
  for(const patch of [{reviewed:false},{reviewed:undefined},{assisted:true},{restoredVin:true},{conflicts:['model']},{recheckSeat:true}])
    assert.deepEqual(typeEvidence(input,[...fleet(2),saved(7,patch)]).fill,{},JSON.stringify(patch));
  assert.deepEqual(typeEvidence(input,cars.slice(1)).fill,{});
});

test('the same car, a duplicate or a shared number is never a second witness',()=>{
  const input=less('seatingCapacity');
  assert.deepEqual(typeEvidence(input,[...fleet(2),saved(5,{},{vin:scan.vin})]).fill,{});
  assert.deepEqual(typeEvidence(input,[...fleet(2),saved(5,{},{plate:scan.plate})]).fill,{});
  assert.deepEqual(typeEvidence(input,[...fleet(2),{...saved(1),id:'copy'}]).fill,{});
  assert.deepEqual(typeEvidence(input,[...fleet(2),saved(5,{},{plate:saved(1).plate})]).fill,{});
  assert.deepEqual(typeEvidence(input,[...fleet(2),saved(5,{},{vin:''})]).fill,{});
});

test('a different VIN prefix or approval number is another type',()=>{
  const input=less('seatingCapacity');
  assert.deepEqual(typeEvidence({...input,vin:'KMHZZ81KBNU654321'},fleet(5)).fill,{});
  assert.deepEqual(typeEvidence({...input,specManagementNumber:'A01-1-00012-0399-1220'},fleet(5)).fill,{});
  assert.deepEqual(typeEvidence({...input,vin:''},fleet(3)).fill,{seatingCapacity:11},'Without a VIN, name, format and number must all agree');
  assert.deepEqual(typeEvidence({...input,vin:'',model:'다른 차'},fleet(5)).fill,{});
});

test('a reading that differs is questioned, never replaced',()=>{
  const r=typeEvidence({...scan,seatingCapacity:1,grossWeightKg:2935},fleet(4));
  assert.deepEqual(r.dispute.map(d=>[d.name,d.read,d.value,d.count]),[['seatingCapacity',1,11,4],['grossWeightKg',2935,2985,4]]);
  assert.deepEqual([r.fill,r.replace],[{},{}]);
  assert.equal(typeEvidence({...scan,registrationFormat:'US4-J36D'},fleet(3)).dispute[0].name,'registrationFormat');
  assert.equal(typeEvidence({...scan,specManagementNumber:'A01-1-00012-0071-1221'},fleet(3)).dispute[0].name,'specManagementNumber');
  assert.deepEqual(typeEvidence({...scan,specManagementNumber:'A01-1-00013-0099-1221',grossWeightKg:3000},fleet(3)).dispute,[],'A genuinely new approval is not questioned');
});

test('only look-alike glyphs or one wrong syllable suggest the confirmed spelling',()=>{
  assert.deepEqual(typeEvidence({...scan,registrationFormat:'US4-J3SD'},fleet(3)).replace,{registrationFormat:format});
  assert.deepEqual(typeEvidence({...scan,model:'가싱 승합'},fleet(3)).replace,{model:name});
  assert.deepEqual(typeEvidence({...scan,model:'전혀 다른 이름'},fleet(3)).replace,{});
  assert.deepEqual(typeEvidence({...less('specManagementNumber'),specReading:'A01-1-00012-0071-1Z20'},fleet(3)).fill,{specManagementNumber:code});
  assert.deepEqual(typeEvidence({...less('specManagementNumber'),specReading:'A01-1-00012-0079-1Z20'},fleet(3)).fill,{});
});

test('one engine designation fixes the displacement across body types',()=>{
  const other=fleet(3).map((c,i)=>({...c,vin:'KNAMC81FBNU'+(200000+i),registrationFormat:'YP8',registrationEvidence:{...c.registrationEvidence,name:'다른 차',format:'YP8',specManagementNumber:'A08-1-00001-0001-1311'}}));
  assert.deepEqual(typeEvidence(less('displacementCc'),other).fill,{displacementCc:2199});
  assert.equal(typeEvidence({...scan,displacementCc:2139},other).dispute[0].name,'displacementCc');
  assert.deepEqual(typeEvidence({...less('displacementCc'),fuelType:'전기'},other).fill,{});
  assert.deepEqual(typeEvidence({...less('displacementCc'),engineType:'N'},other).fill,{});
});

test('conflicting or reconstructed input is left alone and inputs are not changed',()=>{
  const input=Object.freeze({...less('seatingCapacity')}),cars=Object.freeze(fleet(3).map(Object.freeze));
  for(const patch of [{conflicts:['model']},{restoredVin:true}])assert.deepEqual(part(typeEvidence({...input,...patch},cars)),empty);
  for(const bad of [null,undefined,{}])assert.deepEqual(typeEvidence(input,bad).fill,{});
  typeEvidence(input,cars);assert.equal(cars[0].registrationEvidence.seatingCapacity,11);
});

test('a restored digit passes only with a second printed fact',()=>{
  const ok=(data,facts)=>assert.deepEqual(unsupported(data,facts),[]),ask=(data,facts)=>assert.equal(unsupported(data,facts).length,1);
  const vin='KMHYC81KBNU654321'; // N = 2022
  ok({modelYear:'2022',restored:['modelYear']},{vin});ok({manufactureYearMonth:'2021-11',restored:['manufactureYearMonth']},{vin});
  ask({modelYear:'2020',restored:['modelYear']},{vin});ask({modelYear:'2022',restored:['modelYear']},{});
  ask({modelYear:'2022',restored:['modelYear']},{vin:'5YJ3E1EB0NF654321'});
  ok({modelYear:'2022',firstRegistrationDate:'2022-03-02',restored:['firstRegistrationDate']},{});
  ask({modelYear:'2022',firstRegistrationDate:'2020-03-02',restored:['firstRegistrationDate']},{});
  ok({restored:['specManagementNumber']},{codeSeen:true});ask({restored:['specManagementNumber']},{});
  ask({restored:['fuelType']},{});ok({restored:['fuelType']},{known:{fuelType:true}});
  ask({formatReview:true},{});ok({formatReview:true},{formatSeen:true});ask({fuelReview:true},{known:{fuelType:true}});
  ok({},{});ok(null);
});

test('one or two confirmed vehicles support nothing, and history never hides a clear second reading',()=>{
  const input={...scan,vehicleType:'중형 승합'},facts={vin:scan.vin};
  const keys=['model','registrationFormat','specManagementNumber','seatingCapacity','grossWeightKg','maxPayloadKg','displacementCc','fuelType'];
  const again=word=>({again:Object.fromEntries(keys.map(k=>[k,word]))});
  for(const n of [0,1,2]){
    const type=typeEvidence(input,fleet(n));
    assert.deepEqual([type.codeSeen,type.formatSeen],[false,false],n+' vehicles');
    const open=data=>unproven(data,again(''),type,facts).open;
    assert.deepEqual(open({...input,engineType:''}),keys,n+' vehicles leave every value open');
    assert.deepEqual(open(input),keys.filter(k=>k!=='fuelType'),'The printed engine code names the fuel');
    assert.equal(unsupported({restored:['specManagementNumber'],formatReview:true},{...type,...facts}).length,2);
  }
  for(const n of [0,1,2,3,8])assert.deepEqual(unproven(input,again('differ'),typeEvidence(input,fleet(n)),facts),{differ:keys,open:[]},n+' vehicles');
  const three=typeEvidence(input,fleet(3));
  assert.deepEqual([three.codeSeen,three.formatSeen],[true,true]);
  assert.deepEqual(unproven(input,again(''),three,facts),{differ:[],open:[]});
  assert.deepEqual(unproven(input,again('agree'),typeEvidence(input,[]),facts),{differ:[],open:[]});
  // Three cars with this number but different formats do not vouch for it.
  const mixed=fleet(3);mixed[2].registrationFormat=mixed[2].registrationEvidence.format='US4-J36D';
  assert.deepEqual([typeEvidence(input,mixed).codeSeen,typeEvidence(input,mixed).formatSeen],[false,false]);
  // The VIN still settles the model year, and only the model year.
  assert.deepEqual(unproven({modelYear:'2022',firstRegistrationDate:'2022-03-02'},{again:{modelYear:'differ',firstRegistrationDate:'differ'}},three,facts).differ,['firstRegistrationDate']);
});
