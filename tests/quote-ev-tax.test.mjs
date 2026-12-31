import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { calculateQuoteTransfer } from '../assets/quote-transfer.mjs';
// Legacy standalone catalog engine. Customer totals below use the transfer UI.
import * as engine from '../assets/quote-ev-tax.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../assets/quote-ev-catalog.json',import.meta.url)));
assert.equal(catalog.rows.length,883);
assert.equal(catalog.rows.filter(r=>r.from<='2026-12-31'&&(!r.until||r.until>'2026-12-31')).length,732);
const quoteEvTax=engine.quoteEvTax;
const input={baseWon:40000000,quoteOn:'2026-12-31',identity:{make:'테슬라',group:'Model 3',grade:'Long Range',vehicleType:'승용'},catalog};
let n=0;
function check(fn){fn();n++;}
for(let pass=0;pass<5;pass++){
 for(const baseWon of [0,1,142,143,19999999,20000000,20000001,20000143,30000000,40000000,80000000,1e12,...Array.from({length:1000},(_,i)=>(i*104729+pass*7919)%100000000)]){
  for(const quoteOn of ['2026-12-31','2027-01-01']){
   const r=quoteEvTax({...input,baseWon,quoteOn});const expected=Math.max(0,Math.floor((baseWon*7-140000000)/1000)*10);
   check(()=>{assert.equal(r.status,'estimate');assert.equal(r.netWon,expected);assert.equal(r.discountWon+r.netWon,r.grossWon);assert.ok(r.discountWon<=1400000);assert.equal(r.provisional,quoteOn.startsWith('2027'));});
  }
 }
 for(const [patch,status] of [
  [{quoteOn:'2028-01-01'},'law-review'],[{quoteOn:'2026-12-17'},'law-review'],[{quoteOn:'2026-02-30'},'invalid'],[{catalog:null},'catalog-review'],[{catalog:{...catalog,reviewed:false}},'catalog-review'],
  [{identity:{make:'테슬라',group:'Model 3',grade:'롱레인지'}},'estimate'],[{identity:{make:'테슬라',group:'모델 Y',grade:'Long Range'}},'estimate'],[{identity:{make:'기아',model:'EV3 롱레인지 2WD'}},'estimate'],
  [{identity:{make:'기아',model:'니로'}},'not-listed'],[{identity:{make:'기아',model:'레이 EV (4인승)'}},'not-listed'],[{identity:{make:'현대',model:'포터II 일렉트릭'}},'not-listed'],[{identity:{make:'현대',model:'G80'}},'not-listed'],[{identity:{make:'테슬라',model:'Model S 90D'}},'identity-review'],[{identity:{make:'테슬라',model:'Model S Plaid'}},'identity-review'],[{identity:{...input.identity,vehicleType:'화물'}},'scope-review'],[{identity:{make:'BMW',model:'320i'}},'not-listed'],[{identity:{make:'테슬라',model:'Model 3'}},'not-listed'],[{manualDeduction:true},'manual'],[{baseWon:-1},'invalid']
 ]){
  const r=quoteEvTax({...input,...patch});check(()=>{assert.equal(r.status,status,JSON.stringify(patch));if(status!=='estimate'){assert.equal(r.netWon,null);assert.equal(r.discountWon,0);}});
 }
}
console.log('PASS',n,'case groups; official catalog, repeated arithmetic and matching');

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
  checkTotals('확인 필요','확인 필요');
}
snapshot={...estimate,taxWon:0,bondWon:0};
checkTotals('440,000','40,440,000');
console.log('PASS customer totals, independent EV status, manual deductions and unresolved amounts');
