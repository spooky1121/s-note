'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crossCheck}=require('../assets/registration-catalog.js');
const model='Mercedes-Benz E 300',registrationFormat='213 048';
const records=Array.from({length:5},(_,i)=>({
  id:'car-'+i,vin:'WDDTEST12RA10000'+i,plate:'998가123'+i,
  registrationFormat,registrationEvidence:{reviewed:true,name:model,format:registrationFormat}
}));
const current={vin:'WDDTEST19RA654321'};
const saved=records[0];
const expected={model,registrationFormat};
const check=(input,cars=records,fragments)=>crossCheck(input,cars,fragments).fill;

test('exact VIN can restore a title, a format or both, without overwriting the input',()=>{
  const input={vin:saved.vin};
  assert.deepEqual(check(input),expected);
  assert.deepEqual(input,{vin:saved.vin});
  assert.deepEqual(check({...input,model:'벤츠 E300'}),{registrationFormat});
  assert.deepEqual(check({...input,registrationFormat:'213048'}),{model});
  assert.deepEqual(check({...input,...expected}),{});
  assert.deepEqual(check({...input,conflicts:['vin']}),{});
  assert.deepEqual(check({plate:saved.plate}),{});
  assert.deepEqual(check({...input,model:'다른 차종'}),{});
});
test('VDS plus one independent field requires five distinct cars and a unique full value',()=>{
  const byFormat={...current,registrationFormat:'213048'};
  const byTitle={...current,model:'mercedes -benz E300'};
  assert.deepEqual(check(byFormat),{model});
  assert.deepEqual(check(byTitle),{registrationFormat});
  for(const incomplete of [records.slice(0,4),Array(5).fill(saved),records.map(r=>({...r,plate:saved.plate}))]){
    assert.deepEqual(check(byFormat,incomplete),{});
    assert.deepEqual(check(byTitle,incomplete),{});
  }
  assert.deepEqual(check({...byTitle,vin:'WDDTEST29RA654321'}),{});
  assert.deepEqual(check({...byFormat,vin:'WDDTEST19RA65432Q'}),{});
  assert.deepEqual(check(current),{});
  assert.deepEqual(check(expected),{});
  const more={id:'extra',vin:'WDDTEST12RA987654',registrationEvidence:{reviewed:true,name:model},registrationFormat:'213045'};
  assert.deepEqual(check(byTitle,[...records,more]),{});
  const mixed=[...records,{...more,registrationFormat,registrationEvidence:{reviewed:true,name:model+' e'}}];
  assert.deepEqual(check(byFormat,mixed),{});
});
test('record mismatches, duplicates and ambiguous variants never produce an identity',()=>{
  for(const query of [
    {vin:saved.vin,plate:records[1].plate},
    {vin:saved.vin,registrationFormat:'213045'},
    {vin:current.vin,plate:saved.plate},
    {vin:saved.vin,model:'Mercedes-Benz E 300 e'}
  ])assert.equal(crossCheck(query,records).blocked,true);
  assert.deepEqual(check({vin:saved.vin},[saved,saved]),{});
  const jeep=records.map((r,i)=>({...r,registrationFormat:'JL74',
    registrationEvidence:{reviewed:true,name:i?'짚 랭글러 사하라':'짚 랭글러 루비콘'}}));
  assert.deepEqual(check({...current,registrationFormat:'JL74'},jeep),{});
  assert.deepEqual(check({...current,model:'Jeep 랭글러 Sahara'},jeep),{});
});
test('a VIN is never created from a year, a name, a format, a plate or the VIN prefix',()=>{
  const query={...expected,plate:saved.plate},part=saved.vin.slice(0,5)+saved.vin.slice(6);
  const second=saved.vin.slice(0,6)+saved.vin.slice(8);
  assert.deepEqual(check(query,records,[part,second]),{vin:saved.vin});
  for(const fragments of [[],[part],[part,second.slice(0,-1)+'1'],[part,part.slice(-6)],['X'+part.slice(1),second]]){
    assert.deepEqual(check(query,records,fragments),{});
  }
  for(const bad of [{plate:''},{model:''},{registrationFormat:''},{registrationFormat:'213049'},{model:'E350'}]){
    assert.deepEqual(check({...query,...bad},records,[part,part]),{});
  }
  assert.deepEqual(check(query,[saved,{...saved,id:'duplicate'}],[part,part]),{});
  assert.deepEqual(check({vin:saved.vin},[{...saved,registrationEvidence:{reviewed:true,name:'주소 1234567'}}]),{registrationFormat});
});
test('previously inferred values do not cast new votes or replace conflicting records',()=>{
  const assisted={...saved,registrationEvidence:{...saved.registrationEvidence,assisted:true}};
  const cars=[assisted,...records.slice(1)];
  assert.deepEqual(check({...current,registrationFormat},cars),{});
  assert.deepEqual(check({...current,model},cars),{});
  assert.deepEqual(check({vin:saved.vin},cars),{});
  assert.equal(crossCheck({...current,plate:saved.plate,registrationFormat},cars).blocked,true);
});
test('the current vehicle can be incomplete and never supplies the fifth independent observation',()=>{
  const blank={...current,id:'current'};
  assert.deepEqual(check({...current,registrationFormat},[blank,...records]),{model});
  assert.deepEqual(check({...current,registrationFormat},[blank,...records.slice(1)]),{});
});
