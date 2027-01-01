import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteRelief, loadQuoteRenewal} from '../assets/quote-transfer.mjs';
import {EV_QUOTE_LIST as list} from '../assets/quote-ev-tax.mjs';

const at='2027-01-01T15:01:00.000Z'; // January 2 in Korea
const fresh={...list,checkedAt:at,verifiedThrough:'2027-01-02',schema:1,reviewed:true};
const input={acquiredOn:'2027-01-02',technology:'BEV',category:'passenger',use:'private',
  make:'테슬라',name:'Model 3 Long Range',cc:0,fuel:'전기'};
const eco={technology:'BEV',status:'가능',source:'제원 일치',effectiveFrom:'2022-03-01',excludedFrom:null};
const quote=(proof,changes={},row={},manual=false,version=list.ecoVersion)=>
  quoteRelief({...input,...changes},{...eco,...row},2800000,manual,version,proof);

test('only an intact same-origin receipt for a reviewed Korean day allows a later automatic deduction',async t=>{
  t.mock.method(Date,'now',()=>Date.parse(at));
  let response;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.cache,'no-store');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.redirect,'error');
    assert.ok(url.pathname.endsWith('/quote-rules/ev-renewal.json'));
    return response();
  });
  const payload=(r,when=at)=>()=>Response.json(r,{headers:{date:new Date(when).toUTCString()}});
  response=payload(fresh);
  const checked=await loadQuoteRenewal();
  assert.ok(checked && Object.isFrozen(checked));
  assert.equal(quote(checked).discountWon,900000);
  assert.equal(quote({...checked}).discountWon,0);
  assert.equal(quote(fresh).discountWon,0);
  assert.equal(quote(checked,{}, {},false,'wrong').discountWon,0);
  assert.equal(quote(checked,{acquiredOn:'2027-01-03'}).discountWon,0);
  assert.equal(quote(checked,{}, {excludedFrom:'2027-01-02'}).discountWon,0);
  assert.equal(quote(checked,{}, {status:'유력'}).discountWon,0);
  assert.equal(quote(checked,{}, {},true).discountWon,0);
  for(const patch of [{reviewed:false},{notice:'2027-1'},{effectiveFrom:'2027-01-01'},
    {source:'wrong'},{schema:2},{ecoVersion:'wrong'},{officialSha256:'wrong'},
    {verifiedThrough:'2027-01-03'},{checkedAt:'2027-01-01T14:59:00.000Z'},
    {checkedAt:'2027-01-01T15:02:00.000Z'},{checkedAt:null}]){
    response=payload({...fresh,...patch});
    assert.equal(await loadQuoteRenewal(),null,JSON.stringify(patch));
  }
  for(response of [payload(fresh,'2027-01-01T14:00:00.000Z'),()=>Response.json(fresh),
    ()=>new Response('not JSON'),()=>new Response(null,{status:502}),()=>{throw Error('offline');}]){
    assert.equal(await loadQuoteRenewal(),null);
  }
  assert.equal(await loadQuoteRenewal(AbortSignal.abort()),null);
});
test('a projected amount is separate from the deduction and unavailable for conflicts, manual relief or invalid evidence',()=>{
  const q=quote(null);
  assert.equal(q.discountWon,0);
  assert.equal(q.eco.status,'유력');
  assert.deepEqual(q.eco.projection,{asOf:'2027-01-01',taxWon:1900000});
  assert.equal(quote(null,{acquiredOn:'2028-01-01'}).eco.projection.taxWon,2100000);
  for(const x of [quote(null,{acquiredOn:'2030-01-01'}),quote(null,{transferDate:'2027-01-01'}),
    quote(null,{cc:1991}),quote(null,{fuel:'하이브리드'}),quote(null,{category:'truck'}),
    quote(null,{}, {excludedFrom:input.acquiredOn}),quote(null,{}, {status:'확인 필요'}),
    quote(null,{}, {status:'유력'}),quote(null,{}, {effectiveFrom:'2027-01-02'}),
    quote(null,{}, {},true),quote(null,{}, {},false,'wrong')]){
    assert.equal(x.discountWon,0);
    assert.equal(x.eco.projection,undefined);
  }
});
