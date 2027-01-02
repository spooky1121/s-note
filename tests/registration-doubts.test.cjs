'use strict';
// Pure checks with invented values. No photo, network or vehicle record.
const test=require('node:test'),assert=require('node:assert/strict');
const {doubts,missingNote}=require('../assets/registration-comparison.js');
const car={vehicleType:'중형 승용',seatingCapacity:5,maxPayloadKg:0,grossWeightKg:2017,displacementCc:1999,
  fuelType:'휘발유',modelYear:'2022',manufactureYearMonth:'2021-11',firstRegistrationDate:'2021-12-03'};
const vin=code=>'KMHTEST12'+code+'A123456';

test('ordinary registrations raise nothing, including empty readings',()=>{
  assert.deepEqual(doubts(car,{vin:vin('N')}),[]);
  for(const value of [null,undefined,{}])assert.deepEqual(doubts(value),[]);
  assert.deepEqual(doubts({vehicleType:'중형 승합',seatingCapacity:11,maxPayloadKg:0,grossWeightKg:3100}),[]);
  assert.deepEqual(doubts({vehicleType:'경형 승합',seatingCapacity:2,displacementCc:999}),[]);
  assert.deepEqual(doubts({vehicleType:'소형 화물',seatingCapacity:3,maxPayloadKg:1000,grossWeightKg:2930}),[]);
  assert.deepEqual(doubts({vehicleType:'중형 승용',fuelType:'전기',displacementCc:null,seatingCapacity:5}),[]);
  assert.deepEqual(doubts({...car,fuelType:'하이브리드(휘발유+전기)'}),[]);
});

test('a dropped or added digit that contradicts the class is questioned',()=>{
  const one=(patch,pattern,ids)=>{const found=doubts({...car,...patch},ids);assert.equal(found.length,1,JSON.stringify(found));assert.match(found[0],pattern);};
  one({vehicleType:'중형 승합',seatingCapacity:1},/승합인데 승차정원이 1명/); // 11 read as 1
  one({seatingCapacity:15},/승용인데 승차정원이 15명/);
  one({maxPayloadKg:2017},/최대적재량/);
  one({modelYear:'2023'},/모델연도 2023년이 최초등록일 2021년/);
  assert.deepEqual(doubts({...car,modelYear:'2022'}),[],'Sold ahead of its model year');
  one({maxPayloadKg:850},/승용인데 최대적재량이 850kg/);
  one({seatingCapacity:1},/승용인데 승차정원이 1명/);
  one({grossWeightKg:9232},/승용인데 총중량이 9232kg/);
  one({vehicleType:'소형 화물',seatingCapacity:3,maxPayloadKg:3005,grossWeightKg:null},/총중량을 읽지 못해/);
  one({engineType:'D4CB'},/D4CB인데 연료가 휘발유/);
  one({model:'투싼 하이브리드'},/하이브리드인데 연료가 휘발유/);
  one({vehicleType:'경형 승용'},/경형인데 배기량이 1999cc/);
  one({fuelType:'전기'},/전기인데 배기량이 1999cc/);
  one({firstRegistrationDate:'2021-10-30'},/최초등록일/);
  one({modelYear:'2027',firstRegistrationDate:null},/연식 문자와 모델연도 2027년/,{vin:vin('N')});
});

test('the model-year letter allows a neighbouring year, a missing model year and importers',()=>{
  const undated={...car,firstRegistrationDate:null};
  for(const year of ['2021','2022','2023'])assert.deepEqual(doubts({...undated,modelYear:year},{vin:vin('N')}),[]);
  assert.deepEqual(doubts({...car,modelYear:null},{vin:vin('N')}),[]);
  assert.deepEqual(doubts({...car,modelYear:null},{vin:vin('M')}),[]);
  assert.match(doubts({...car,modelYear:null},{vin:vin('G')})[0],/제작연도 2021년/);
  assert.deepEqual(doubts({...undated,modelYear:'2027'},{vin:'WBA'+vin('N').slice(3)}),[]);
  assert.deepEqual(doubts({...undated,modelYear:'2027'},{vin:vin('0')}),[]);
  assert.deepEqual(doubts({...undated,modelYear:'2027'},{vin:'KMH'}),[]);
  // The letter repeats every 30 years.
  assert.deepEqual(doubts({modelYear:'1992'},{vin:vin('N')}),[]);
});

test('input is never changed',()=>{
  const row=Object.freeze({...car,seatingCapacity:15});
  doubts(row,Object.freeze({vin:vin('N')}));assert.equal(row.seatingCapacity,15);
});

test('missing cells are named for the photo that was taken',()=>{
  const all={specManagementNumber:'A08-1-00115-0237-1321',seatingCapacity:5,grossWeightKg:2017,maxPayloadKg:0,displacementCc:1999,fuelType:'휘발유'};
  assert.equal(missingNote(all,true),'');assert.equal(missingNote(all,false),'');
  const held=missingNote({...all,seatingCapacity:null},true);
  assert.match(held,/비워 둔 칸: 승차정원\./);assert.doesNotMatch(held,/다시 찍/);
  const cut=missingNote({fuelType:'전기'},false);
  assert.match(cut,/네 모서리가 모두 보이게 다시 찍거나.*제원관리번호, 승차정원, 총중량, 최대적재량\.$/);
  assert.doesNotMatch(cut,/배기량/);
  assert.match(missingNote({fuelType:'하이브리드(휘발유+전기)'},false),/배기량/);
  assert.doesNotMatch(missingNote({...all,maxPayloadKg:null},true,{skip:['maxPayloadKg']}),/최대적재량/);
});
