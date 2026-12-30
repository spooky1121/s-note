import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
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
// Real core excerpt executed with synthetic quote form fields. In the repo,
// extract it directly from the complete production source, not copied logic.
const corePath=new URL('../snote-app-core.js',import.meta.url);
const core=fs.existsSync(corePath)?fs.readFileSync(corePath,'utf8'):fs.readFileSync(new URL('./quote-integration-excerpt.js',import.meta.url),'utf8');
const snippet=core.slice(core.indexOf('let quoteCarId=null;'),core.includes('let snote95DocumentLogoReady')?core.indexOf('let snote95DocumentLogoReady'):undefined);
const fields={};const $=id=>fields[id]||=( {value:'',textContent:'',previousElementSibling:{textContent:''}} );
const context=vm.createContext({$,engine,catalog,assert,console});
vm.runInContext(snippet,context);
vm.runInContext(`
 quoteVehiclePrice=40000000;
 quoteEvContext={engine,catalog,quoteOn:'2027-01-01',identity:{make:'테슬라',group:'Model Y',grade:'Long Range'}};
 $('quote-sellingfee').value='440,000';updateQuoteTotals();
 assert.equal($('quote-acquisition').textContent,'1,400,000');
 assert.match($('quote-acquisition').previousElementSibling.textContent,/잠정/);
 assert.equal($('quote-transfer-subtotal').textContent,$('quote-bank-transfer').textContent);
 assert.equal($('quote-grand-total').textContent,quoteComma(quoteVehiclePrice+Number($('quote-bank-transfer').textContent.replaceAll(',',''))));
 $('quote-fee-label').value='전기차 감면';$('quote-fee').value='-1,400,000';updateQuoteTotals();
 assert.equal($('quote-acquisition').textContent,'2,800,000');
 assert.equal($('quote-transfer-subtotal').textContent,$('quote-bank-transfer').textContent);
 $('quote-fee-label').value='';$('quote-fee').value='';snoteQuoteEvReset();updateQuoteTotals();
 assert.equal($('quote-acquisition').textContent,'2,800,000');
 assert.doesNotMatch($('quote-acquisition').previousElementSibling.textContent,/감면/);
 `,context);
console.log('PASS core quote totals, payment total, manual deduction suppression and reset');
