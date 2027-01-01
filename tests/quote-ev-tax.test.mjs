import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createQuoteRegistry} from '../assets/quote-registry.mjs';
import manifest from '../assets/quote-rules/manifest.mjs';
import { calculateQuoteTransfer, quoteRelief } from '../assets/quote-transfer.mjs';
// Legacy standalone catalog engine. Customer totals below use the transfer UI.
import * as engine from '../assets/quote-ev-tax.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../assets/quote-ev-catalog.json',import.meta.url)));
const environmentalCsv=fs.readFileSync(new URL('../assets/quote-rules/environmental_vehicle_registry.csv',import.meta.url),'utf8');
const registry=createQuoteRegistry({environmentalCsv,versions:manifest});
catalog.registry=registry;
assert.equal(catalog.rows.length,883);
assert.equal(catalog.verifiedThrough,engine.EV_QUOTE_LIST.verifiedThrough);
assert.equal(catalog.rows.filter(r=>r.from<='2027-01-01'&&(!r.until||r.until>'2027-01-01')).length,732);
const specs={efficiency:5.6,voltage:360,capacity:236,rangeKm:528,drive:'4륜구동(상시)',tires:'235/45R18'};
assert.equal(catalog.rows.filter(r=>r.from<='2026-12-31'&&(!r.until||r.until>'2026-12-31')).length,732);
const quoteEvTax=engine.quoteEvTax;
const input={baseWon:40000000,quoteOn:'2026-12-31',identity:{...specs,make:'테슬라',group:'Model 3',grade:'Long Range',vehicleType:'승용'},catalog};
let n=0;
function check(fn){fn();n++;}
for(let pass=0;pass<5;pass++){
 for(const baseWon of [0,1,142,143,19999999,20000000,20000001,20000143,30000000,40000000,80000000,1e12,...Array.from({length:1000},(_,i)=>(i*104729+pass*7919)%100000000)]){
  for(const [quoteOn,cap] of [['2026-12-31',1400000],['2027-01-01',900000]]){
   const r=quoteEvTax({...input,baseWon,quoteOn});const expected=Math.max(0,Math.floor((baseWon*7-cap*100)/1000)*10);
   check(()=>{assert.equal(r.status,'estimate');assert.equal(r.netWon,expected);assert.equal(r.discountWon+r.netWon,r.grossWon);assert.ok(r.discountWon<=cap);assert.equal(r.provisional,false);});
  }
 }
 for(const [patch,status] of [
  [{quoteOn:'2028-01-01'},'catalog-review'],[{quoteOn:'2026-12-17'},'catalog-review'],
  [{quoteOn:'2027-01-02'},'catalog-review'],[{quoteOn:'2029-12-31'},'catalog-review'],[{quoteOn:'2030-01-01'},'law-review'],[{quoteOn:'2026-02-30'},'invalid'],[{catalog:null},'catalog-review'],[{catalog:{...catalog,reviewed:false}},'catalog-review'],
  [{identity:{...specs,make:'테슬라',group:'Model 3',grade:'롱레인지'}},'estimate'],[{identity:{...specs,make:'테슬라',group:'모델 Y',grade:'Long Range',efficiency:5.4,rangeKm:511,tires:'255/45R19'}},'estimate'],[{identity:{make:'기아',model:'EV3 롱레인지 2WD',efficiency:5.4,voltage:343,capacity:237,rangeKm:501,drive:'전륜구동',tires:'215/60R17'}},'estimate'],
  [{identity:{make:'기아',model:'니로'}},'not-listed'],[{identity:{make:'기아',model:'레이 EV (4인승)'}},'not-listed'],[{identity:{make:'현대',model:'포터II 일렉트릭'}},'not-listed'],[{identity:{make:'현대',model:'G80'}},'not-listed'],[{identity:{make:'테슬라',model:'Model S 90D'}},'identity-review'],[{identity:{make:'테슬라',model:'Model S Plaid'}},'identity-review'],[{identity:{...input.identity,vehicleType:'화물'}},'scope-review'],[{identity:{make:'BMW',model:'320i'}},'not-listed'],[{identity:{make:'테슬라',model:'Model 3'}},'not-listed'],[{manualDeduction:true},'manual'],[{baseWon:-1},'invalid']
 ]){
  const r=quoteEvTax({...input,...patch});check(()=>{assert.equal(r.status,status,Object.keys(patch).join(','));if(status!=='estimate'){assert.equal(r.netWon,null);assert.equal(r.discountWon,0);}});
 }
}
console.log('PASS',n,'case groups; official catalog, repeated arithmetic and matching');

// The statute is verified through 2029. A future legal cap by itself does
// not prove that this vehicle will be in the applicable ministry notice.
const car={...specs,make:'테슬라',name:'Model 3 Long Range',category:'passenger',use:'private',
  fuel:'전기',technology:'BEV',cc:0,acquiredOn:'2027-01-01',transferDate:'2027-03-15'};
const lookup=v=>registry.matchEco({...v,model:v.name,transferDate:v.acquiredOn});
function relief(patch={},gross=2800000,manual=false,version=manifest.eco){
 const v={...car,...patch};
 return quoteRelief(v,lookup(v),gross,manual,version);
}
for(const [acquiredOn,cap,applied] of [
 ['2026-12-31',1400000,1400000],['2027-01-01',900000,900000],['2027-01-02',900000,0],
 ['2027-12-31',900000,0],['2028-01-01',700000,0],['2029-12-31',700000,0],['2030-01-01',0,0],
 ['2027-02-29',0,0],['',0,0]
]){
 assert.equal(engine.evQuoteCapWon(acquiredOn),cap);
 assert.equal(relief({acquiredOn}).discountWon,applied);
 assert.equal(quoteEvTax({...input,acquiredOn}).discountWon,applied);
}
assert.equal(40000000*7/100-relief().discountWon,1900000);
assert.equal(quoteEvTax({...input,acquiredOn:car.acquiredOn}).netWon,1900000);
assert.match(relief().eco.source,/제22178호/);
for(const [transferDate,expected] of [['2026-12-31',0],['2027-01-01',900000],['2027-03-10',900000],['',900000]]){
 const legacy=quoteEvTax({...input,acquiredOn:car.acquiredOn,transferDate});
 const actual=relief({transferDate});
 assert.equal(legacy.discountWon,expected);
 assert.equal(actual.discountWon,expected);
 if(!expected){
  assert.equal(legacy.status,'date-review');
  assert.equal(actual.eco.status,'확인 필요');
  assert.equal(quoteEvTax({...input,acquiredOn:car.acquiredOn,identity:{...input.identity,transferDate}}).status,'date-review');
 }
}
for(const amount of [0,700000,900000])assert.equal(amount-relief({},amount).discountWon,0);
for(const patch of [{capacity:235},{tires:''},{rangeKm:527},{make:''},{cc:100},{fuel:'PHEV'},
 {technology:'HEV'},{category:'truck'},{use:'business'},{legalException:true}]){
 assert.equal(relief(patch).discountWon,0,JSON.stringify(patch));
}
// Conflicting fuel or displacement must not be lost behind an exact
// catalogue hit, including when the caller supplies a cached result.
for(const fuel of ['가솔린+전기','디젤','엘피지','LＰＧ','CNG','전기+휘발유','HEV','수소전기','미상',{}]){
 assert.equal(relief({fuel}).discountWon,0);
 assert.equal(quoteEvTax({...input,identity:{...input.identity,fuel}}).discountWon,0);
}
for(const fuel of ['전기','전 기','전기차','전기자동차','전기 (배터리)','ＥＶ','BEV','electric','',null]){
 assert.equal(relief({fuel}).discountWon,900000);
}
for(const cc of [1998,'1998cc','0x0','미상',false]){
 assert.equal(quoteRelief({...car,cc},lookup(car),2800000,false,manifest.eco).discountWon,0);
}
for(const patch of [{manufactureYearMonth:'2027-02'},{manufactureYear:2028},
 {manufactureYearMonth:'2027-01',manufactureYear:2026},{manufactureYearMonth:'2026-13'}]){
 assert.equal(relief(patch).discountWon,0);
 assert.equal(quoteEvTax({...input,identity:{...input.identity,...patch}}).discountWon,0);
}
assert.equal(relief({manufactureYearMonth:'2027-01',manufactureYear:2027,modelYear:2028}).discountWon,900000);
for(const name of ['레이 EV (4인승)','봉고III EV','PV5 카고','포터Ⅱ 일렉트릭']){
 assert.equal(quoteRelief({...car,make:'기아',name},lookup(car),2800000,false,manifest.eco).discountWon,0);
}
for(const patch of [{excludedFrom:car.acquiredOn},{effectiveFrom:'2027-01-02'},
 {excludedFrom:'2027-02-29'},{status:'유력'},{status:'확인 필요'},{status:'불가능'},{source:null}]){
 assert.equal(quoteRelief(car,{...lookup(car),...patch},2800000,false,manifest.eco).discountWon,0);
}
assert.equal(relief({},2800000,false,'unreviewed').discountWon,0);
assert.equal(relief({},2800000,true).discountWon,0);
for(const identity of [{...input.identity,capacity:235},{...input.identity,voltage:''},
 {...input.identity,technology:'PHEV'},{...input.identity,use:'business'}]){
 assert.equal(quoteEvTax({...input,identity,acquiredOn:car.acquiredOn}).discountWon,0);
}
assert.equal(quoteEvTax({...input,acquiredOn:car.acquiredOn,manualDeduction:true}).discountWon,0);
console.log('PASS 22178 statutory boundaries, catalogue coverage, specifications and manual relief');

const core=fs.readFileSync(new URL('../snote-app-core.js',import.meta.url),'utf8');
const start=core.indexOf('let quoteCarId=null;'), end=core.indexOf('let snote95DocumentLogoReady',start);
assert(start>=0 && end>start);
const fields={};
const $=id=>fields[id]||={value:'',textContent:''};
const saleWon=40_000_000;
const tax=calculateQuoteTransfer({
  saleWon, acquiredOn:'2027-01-01', category:'passenger', use:'private',
  standardWon:35_000_000, standardConfirmed:true, fuel:'전기'
});
assert.equal(tax.taxWon,2_800_000);
const estimate={saleWon,taxWon:tax.taxWon,bondWon:100_920,faceWon:1_200_000,versions:tax.versions};
let snapshot;
const context=vm.createContext({$,SnoteQuoteTransferUI:{snapshot:()=>snapshot}});
vm.runInContext("'use strict';\n"+core.slice(start,end),context);
// The UI owns these inputs. Totals must use the current snapshot, even during edits.
fields['quote-acquisition']=Object.freeze({value:'2,800,000',textContent:''});
fields['quote-bond']=Object.freeze({value:'100,920',textContent:''});
$('quote-sellingfee').value='440,000';
function checkTotals(transfer,grand) {
  context.updateQuoteTotals();
  assert.equal($('quote-transfer-subtotal').textContent,transfer);
  assert.equal($('quote-bank-transfer').textContent,transfer);
  assert.equal($('quote-grand-total').textContent,grand);
  assert.equal($('quote-bank-car').textContent,'40,000,000');
}
for(const evStatus of ['가능','불가능','확인 필요']) {
  snapshot={...estimate,evStatus};
  checkTotals('3,340,920','43,340,920');
}
snapshot={...estimate,evStatus:'가능'};
$('quote-fee-label').value='전기차 감면';
$('quote-fee').value='-1,400,000';
checkTotals('1,940,920','41,940,920');
$('quote-fee-label').value='';
$('quote-fee').value='';
checkTotals('3,340,920','43,340,920');
for(const key of ['taxWon','bondWon']) {
  snapshot={...estimate,[key]:null};
  checkTotals('—','—');
}
snapshot={...estimate,taxWon:0,bondWon:0};
checkTotals('440,000','40,440,000');
console.log('PASS customer totals, independent EV status, manual deductions and unresolved amounts');
