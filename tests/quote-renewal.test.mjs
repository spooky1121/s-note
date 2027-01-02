import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteRelief, loadQuoteRenewal} from '../assets/quote-transfer.mjs';
import {EV_QUOTE_LIST as list, evQuoteListCovers} from '../assets/quote-ev-tax.mjs';

const at='2027-01-01T15:01:00.000Z'; // January 2 in Korea
const fresh={...list,checkedAt:at,verifiedThrough:'2027-01-02',schema:1,reviewed:true};
const input={acquiredOn:'2027-01-02',technology:'BEV',category:'passenger',use:'private',
  make:'테슬라',name:'Model 3 Long Range',cc:0,fuel:'전기'};
const eco={technology:'BEV',status:'가능',source:'제원 일치',effectiveFrom:'2022-03-01',excludedFrom:null};
const quote=(proof,changes={},row={},manual=false,version=list.ecoVersion)=>
  quoteRelief({...input,...changes},{...eco,...row},2800000,manual,version,proof);

test('only an intact same-origin receipt moves the displayed comparison day; the relief itself does not expire',async t=>{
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
  assert.equal(quote(checked).eco.reviewedThrough,'2027-01-02');
  for(const proof of [null,{...checked},fresh]){
    assert.equal(quote(proof).discountWon,900000);
    assert.equal(quote(proof).eco.reviewedThrough,'2027-01-01');
  }
  assert.equal(quote(checked,{}, {},false,'wrong').discountWon,0);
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
test('the relief continues until a later notice, the statutory period or a listed exclusion ends it',()=>{
  for(const [acquiredOn,won] of [['2026-12-17',0],['2026-12-18',1400000],['2027-01-03',900000],['2027-07-01',900000],
    ['2027-12-31',900000],['2028-01-01',700000],['2029-12-31',700000],['2030-01-01',0]]){
    const q=quote(null,{acquiredOn});
    assert.equal(q.discountWon,won,acquiredOn);
    assert.equal(q.eco.status,won?'확정':'유력',acquiredOn);
    assert.equal('projection' in q.eco,false);
  }
  assert.equal(list.supersededFrom,null);
  const next={...list,supersededFrom:'2027-03-01'};
  assert.equal(evQuoteListCovers('2027-02-28',list.ecoVersion,next),true);
  assert.equal(evQuoteListCovers('2027-03-01',list.ecoVersion,next),false);
  for(const x of [quote(null,{transferDate:'2027-01-01'}),quote(null,{cc:1991}),quote(null,{fuel:'하이브리드'}),
    quote(null,{category:'truck'}),quote(null,{use:'business'}),quote(null,{registrationCompared:false}),
    quote(null,{}, {excludedFrom:input.acquiredOn}),quote(null,{}, {status:'확인 필요'}),
    quote(null,{}, {effectiveFrom:'2027-01-03'}),quote(null,{}, {},true),quote(null,{}, {},false,'wrong')]){
    assert.equal(x.discountWon,0);
  }
});
