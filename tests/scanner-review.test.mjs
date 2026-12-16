import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {extractReview,classifyReview,prepareReview} from '../functions/_shared/scanner-review.mjs';
import {onRequest} from '../functions/api/scanner-review.js';
import {inspectAPIRequest} from '../functions/_shared/api-security.js';
import fixtureModule from './scanner-review-fixture.cjs';
const {fixture,ACCOUNTANT,ADMIN,COMPANY,FOREIGN,OWNER,env}=fixtureModule;

const annotation=(text,confidence=.98)=>({pages:[{blocks:[{paragraphs:[{words:text.split(' ').map(w=>({confidence,symbols:[...w].map(text=>({text}))}))}]}]}]});
const front='자동차성능상태점검기록부 차량번호 ';
const back='자동차 기타정보 점검 장면 촬영 사진';
const a={id:'a',owner:OWNER,plate:'123가4567',vin:'KMHXX00ABCD123456'};
const b={id:'b',owner:OWNER,plate:'13나8901',vin:'KMHXX00ABCD123457'};
const cars=[a,b];
const page=(text,n,source='capture',props={})=>({...extractReview(annotation(text)),source,number:n,ordered:true,hash:source+n,...props});
const first=page(front+a.plate,1),second=page(back,2);
const group=(...pages)=>classifyReview(pages,cars);
const choice=p=>({key:p.key,hash:p.hash,...p.car});
test('document classes, only identifiers retained',()=>{
 for(const [text,kind] of [['자동차등록증 자동차등록번호 '+a.plate,'registration'],[front+a.plate,'performance'],[back,'performanceBack'],
  ['성능점검 책임보험 가입확인서','insurance'],['보통약관 보험약관','terms'],['차량인수증','receipt'],['임의서류','other']]){
  const p=extractReview(annotation(text+' 비공개정보'));
  assert.equal(p.kind,kind);assert.deepEqual(Object.keys(p),['kind','plate','vin','uncertain']);
  assert.ok(!JSON.stringify(p).includes('비공개정보'));
 }
});
test('feeder forward, reverse, unreadable photo, insurance and order explanation',()=>{
 assert.equal(group(first,second)[1].state,'order');
 const reversed=group(page(back+' 흐림',1),page(front+a.plate,2));
 assert.equal(reversed[0].reason,'다음 페이지의 성능지 앞장');assert.equal(reversed[0].car,a);
 assert.equal(group(page('성능점검 책임보험 확인서 차량번호 '+a.plate,1),page('보험약관',2))[1].state,'order');
 assert.equal(group(first,page('보험약관',2))[1].state,'review');
});
test('no inference between jobs, unverified sequence, gaps, competing fronts or backs, conflicting photo',()=>{
 for(const rows of [[first,page(back,2,'other')],[first,{...second,ordered:false}],[first,page(back,3)],
  [first,second,page(front+b.plate,3)],[first,second,page(front+a.plate,3)],[first,page(back+' '+b.plate,2)]]){
  assert.equal(group(...rows)[1].state,'review');
 }
 const arr=group(page(back,1),page(front+a.plate,2),page(back,3));
 assert.deepEqual(arr.map(p=>p.state),['review','match','review']);
});
test('exact IDs, ambiguity, low confidence and VIN mismatch fail closed',()=>{
 assert.equal(group(page(front+a.plate+' 차대번호 '+a.vin,1))[0].state,'match');
 assert.equal(group(page(front+a.plate+' 차대번호 '+b.vin,1))[0].state,'review');
 assert.equal(group(page(front+a.plate+' 차대번호 오류',1))[0].state,'review');
 assert.equal(group(page('자동차등록증 최초등록일 차대번호 '+b.vin,1))[0].car,b);
 assert.equal(classifyReview([first],[a,{...a,id:'c'}])[0].state,'review');
 assert.equal(group({...first,...extractReview(annotation(front+a.plate,.6))})[0].state,'review');
 assert.equal(group(page(front+a.plate+' '+b.plate,1))[0].state,'review');
});
test('manual reassignment, excluded front, duplicate scans and forged owner',()=>{
 const rows=group(first,second),choices=rows.map(choice),run=c=>prepareReview(rows,cars,[],c);
 assert.equal(run(choices).length,2);
 assert.throws(()=>run([choices[1]]));assert.throws(()=>run([{...choices[0],...b,manual:true},choices[1]]));
 assert.throws(()=>run([{...choices[0],owner:FOREIGN,manual:true}]));
 assert.equal(run([{...choices[0],...b,manual:true}])[0].car,b);
 const dup=group(first,{...first,source:'copy'});assert.ok(dup.every(p=>p.duplicate));
 assert.throws(()=>prepareReview(dup,cars,[],[choice(dup[0])]));
 assert.equal(prepareReview(dup,cars,[],[{...choice(dup[0]),manual:true}]).length,1);
});
test('real scanner SQL, immutable order, company and session gates, rollback and competing confirmation',async t=>{
 const f=await fixture();
 t.after(async()=>f.db.close());
 const {call,db,value}=f;
 for(const role of ['authenticated','anon'])await assert.rejects(call('history',{offset:0},ACCOUNTANT,COMPANY,role));
 for(const actor of [ADMIN,OWNER])await assert.rejects(call('history',{offset:0},actor));
 await assert.rejects(call('history',{offset:0},ACCOUNTANT,FOREIGN));
 await f.cars([a,b]);
 const requests=[randomUUID(),randomUUID()],source=randomUUID(),sources=[source];
 await call('batch',{source,requests,ordered:true});
 await assert.rejects(call('batch',{source:randomUUID(),requests:[...requests].reverse(),ordered:true}));
 assert.deepEqual(await call('history',{offset:0}),[]);
 for(const [i,p] of [first,second].entries()){
  const hash=String(i+1).repeat(64);
  const saved=await f.saved('registration',a.plate,{requestId:requests[i],sha256:hash});
  const base={source,number:i+1},record=await call('page',base);
  assert.equal(record.scan,saved.o.id);
  const object=randomUUID();await f.store(COMPANY+'/'+source+'/'+object,Buffer.alloc(2),'image/jpeg');
  await call('store',{...p,...base,hash,object,mime:'image/jpeg'});
 }
 const state=await call('preview',{sources});
 assert.equal(state.pages.length,2);
 assert.equal((await call('history',{offset:0}))[0].batch,true);
 const rows=classifyReview(state.pages,state.cars),choices=prepareReview(state.pages,state.cars,[],rows.map(choice));
 const batch={sources,version:state.version,choices};
 assert.equal(choices[1].method,'order');
 const count=()=>value('select count(*)::int from snote_scanner_private.review_links');
 assert.equal(await count(),0);
 await assert.rejects(call('confirm',{...batch,choices:[choices[0],{...choices[1],car:{...choices[1].car,owner:FOREIGN}}]}));
 assert.equal(await count(),0);
 await assert.rejects(call('confirm',batch,ACCOUNTANT,FOREIGN));
 await f.cars([b]);await assert.rejects(call('confirm',batch));
 assert.equal(await count(),0);assert.equal((await call('history',{offset:0})).length,1);
 await f.cars([a,b]);assert.equal((await call('confirm',batch)).count,2);
 await assert.rejects(call('confirm',batch));
 assert.equal((await call('attached',{id:'a'})).length,2);
 assert.equal((await call('attached',{id:'b'})).length,0);
 assert.equal(await value('select count(*)::int from public.zc_media'),0);
 await db.query('update auth.sessions set not_after=now()-interval \'1 minute\' where id=$1',[f.sessions.get(ACCOUNTANT)]);
 await assert.rejects(call('attached',{id:'a'}));
});
test('API registration, request bounds and origin',async()=>{
 const body=JSON.stringify({action:'history',companyId:COMPANY,offset:0});
 const make=origin=>new Request('https://local.example/api/scanner-review',{method:'POST',headers:{origin,authorization:'Bearer a.b.c','Content-Type':'application/json'},body});
 assert.ok(inspectAPIRequest(make('https://local.example')).policy);
 assert.equal((await onRequest({request:make('https://foreign.example'),env})).status,403);
});
