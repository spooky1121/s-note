import {quoteEvTax} from '../assets/quote-ev-tax.mjs';
function verify(fn) {
 const catalog={reviewed:true,notice:'2026-160',effectiveFrom:'2026-12-18',verifiedThrough:'2026-12-31',rows:[{make:'TEST MAKER',registrationFormat:'TEST-A',powertrain:'BEV'},{make:'TEST MAKER',registrationFormat:'TEST-H',powertrain:'HEV'}]};
 const input={baseWon:40000000,acquiredOn:'2026-12-31',make:'TEST MAKER',registrationFormat:'TEST-A',catalog};
 let count=0;
 function assert(ok,label){if(!ok)throw Error(label);count++;}
 for(let pass=0;pass<5;pass++){
  for(const baseWon of [0,1,142,143,19999999,20000000,20000001,20000143,30000000,40000000,80000000,1e12]){
   const r=fn({...input,baseWon});const expected=Math.max(0,Math.floor((baseWon*7-140000000)/1000)*10);
   assert(r.status==='applied'&&r.netWon===expected&&r.discountWon+r.netWon===r.grossWon,'boundary '+baseWon);
  }
  for(let i=0;i<1000;i++){const baseWon=(i*104729+pass*7919)%100000000;const r=fn({...input,baseWon});assert(r.netWon===Math.max(0,Math.floor((baseWon*7-140000000)/1000)*10),'sweep '+i);}
  for(const [patch,status] of [[{acquiredOn:'2027-01-01'},'law-review'],[{acquiredOn:'2026-12-17'},'catalog-review'],[{acquiredOn:'2026-02-30'},'invalid'],[{catalog:null},'catalog-review'],[{catalog:{...catalog,reviewed:false}},'catalog-review'],[{registrationFormat:''},'identity-review'],[{registrationFormat:'TEST-AB'},'not-listed'],[{registrationFormat:'TEST-H'},'not-bev'],[{make:'OTHER'},'not-listed'],[{manualDeduction:true},'manual'],[{catalog:{...catalog,rows:[...catalog.rows,catalog.rows[0]]}},'ambiguous'],[{baseWon:-1},'invalid']]){
   const r=fn({...input,...patch});assert(r.status===status&&r.discountWon===0&&r.netWon===null,status);
  }
 }
 return count;
}
console.log('PASS',verify(quoteEvTax),'checks; synthetic fixtures only');
