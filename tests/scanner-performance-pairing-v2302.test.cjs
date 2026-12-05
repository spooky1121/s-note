const test=require('node:test');
const assert=require('node:assert/strict');
const {createPerformancePairing}=require('../assets/scanner.js');
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const id=n=>'draft:'+uuid(n);
const initial=Date.parse('2026-12-05T10:00:00.000Z');
function fixture(limit){let clock=initial;const chain=createPerformancePairing({now:()=>clock,...(limit?{limit}:{})});return{chain,advance:ms=>{clock+=ms;}};}
function first(n,patch={}){return{requestId:uuid(n),source:{sha256:'a'.repeat(64)},proof:'first'+n+'.signature',expiresAt:new Date(initial+1800000).toISOString(),analysis:{documentType:'performance-1',label:'자동차 성능지 1장',rotation:0,orientation:'portrait',needsReview:false,plate:'123가4567',plateNeedsReview:false,plateStatus:'ready'},...patch};}

test('the immediately preceding captured first page supplies bounded proof metadata only',()=>{
 const {chain}=fixture();chain.append(id(1));chain.note(id(1),{...first(1),file:new Blob(['private image']),rawText:'PRIVATE_OCR'});chain.append(id(2));
 const prior=chain.previous(id(2));assert.equal(prior.plate,'123가4567');assert.equal(prior.requestId,uuid(1));assert.equal(prior.proof,'first1.signature');assert(Object.isFrozen(prior));
 assert.deepEqual(Object.keys(prior).sort(),['sourceId','requestId','proof','expiresAt','plate','sha256'].sort());assert(!JSON.stringify(prior).includes('PRIVATE'));assert.equal(chain.matches(id(2),prior),true);
});
test('saving the current first page retains its proof for a following flatbed scan',()=>{
 const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1));assert.equal(chain.saved(id(1),uuid(21)),true);chain.append(id(2));assert.equal(chain.previous(id(2)).plate,'123가4567');
});
test('a registration, unknown page or second page between captures blocks an older first page',()=>{
 for(const documentType of ['registration','unclassified','performance-2']){const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1));chain.append(id(2));chain.note(id(2),first(2,{analysis:{...first(2).analysis,documentType}}));chain.append(id(3));assert.equal(chain.previous(id(3)),null);}
});
test('unresolved, uncertain and malformed first-page results never establish a parent',()=>{
 for(const patch of [{plateStatus:'review',plate:null,plateNeedsReview:true},{plate:'123X4567'},{needsReview:true},{orientation:'unknown'},{rotation:45},{label:'미분류'}]){
  const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1,{analysis:{...first(1).analysis,...patch}}));chain.append(id(2));assert.equal(chain.previous(id(2)),null);
 }
 for(const patch of [{requestId:uuid(9)},{proof:'unsafe proof'},{proof:'x'.repeat(4097)},{expiresAt:'2026-02-30T00:00:00.000Z'},{expiresAt:new Date(initial+3600000).toISOString()},{source:{sha256:'bad'}}]){
  const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1,patch));chain.append(id(2));assert.equal(chain.previous(id(2)),null);
 }
});
test('new pairings stop at parent expiry while a separately signed child is not revoked by time alone',()=>{
 const f=fixture(),{chain}=f;chain.append(id(1));chain.note(id(1),first(1));chain.append(id(2));const prior=chain.previous(id(2));f.advance(1799999);assert.equal(chain.previous(id(2)),prior);f.advance(1);assert.equal(chain.previous(id(2)),null);assert.equal(chain.matches(id(2),prior),true);
});
test('deleting the first draft or its saved inbox row invalidates a captured dependent proof',()=>{
 for(const saved of [false,true]){const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1));if(saved)chain.saved(id(1),uuid(21));chain.append(id(2));const prior=chain.previous(id(2));assert.equal(chain.remove(saved?uuid(21):id(1)),true);assert.equal(chain.previous(id(2)),null);assert.equal(chain.matches(id(2),prior),false);assert.equal(chain.remove(id(1)),false);}
});
test('a removed capture remains a boundary rather than joining around it',()=>{
 const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1));chain.append(id(2));chain.remove(id(2));chain.append(id(3));assert.equal(chain.previous(id(3)),null);
});
test('a revised first-page proof or plate invalidates an earlier unsaved association',()=>{
 const {chain}=fixture();chain.append(id(1));chain.note(id(1),first(1));chain.append(id(2));const prior=chain.previous(id(2));chain.note(id(1),first(1,{proof:'changed.signature',analysis:{...first(1).analysis,plate:'45나6789'}}));assert.equal(chain.matches(id(2),prior),false);assert.equal(chain.previous(id(2)).plate,'45나6789');chain.note(id(1),null);assert.equal(chain.previous(id(2)),null);
});
test('history metadata cannot prime an uncaptured anchor and a reset cannot reuse an old sequence',()=>{
 const {chain}=fixture();assert.equal(chain.note(id(99),first(99)),false);chain.append(id(2));assert.equal(chain.previous(id(2)),null);chain.append(id(1));chain.note(id(1),first(1));chain.reset();chain.append(id(2));assert.equal(chain.previous(id(2)),null);assert.equal(chain.saved(id(1),uuid(21)),false);
});
test('the metadata chain remains bounded and duplicate captures do not change order',()=>{
 const {chain}=fixture(2);chain.append(id(1));chain.note(id(1),first(1));assert.equal(chain.append(id(1)),false);chain.append(id(2));assert.equal(chain.previous(id(2)).requestId,uuid(1));chain.append(id(3));assert.equal(chain.note(id(1),first(1)),false);assert.equal(chain.previous(id(2)),null);assert.equal(chain.append('history-id'),false);
});
