import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {handler} from '../scripts/preview/registration-receiver.mjs';
import schema from '../assets/registration-summary.js';
const {JSDOM}=createRequire(import.meta.url)('./encar/node_modules/jsdom');
const script=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const prod='https://s-note.kr',origin='https://'+'a'.repeat(32)+'--8788--preview.chatgpt.site';
const numbers=()=>({total:4,selected:2,processed:2,failed:0,derivedMake:1,derivedOrigin:0,price:0,standard:0,tax:0,
  fields:Array.from({length:16},()=>[1,0,1,0])});
const signal=(w,source,origin,data)=>w.dispatchEvent(new w.MessageEvent('message',{source,origin,data}));
function setup(t,{count=3,host=prod,pair=true}={}){
  const w=new JSDOM('<button id="snote-registration-audit-open"></button>',{url:host,runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const calls=[],reports=[],approved=new Set(),files=new Set();
  w.opener={closed:false,postMessage:(data,to)=>{if(typeof data==='object')reports.push({data,to});}};
  w.currentUser={role:'admin'};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  let next=0;
  w.URL.createObjectURL=()=>'blob:https://s-note.kr/'+(++next);
  w.URL.revokeObjectURL=()=>{};
  w.SnoteRegistrationAuditBridge={
    valid:()=>true,current:()=>true,release(){calls.push('release')},finish(){calls.push('finish')},
    async count(){calls.push('count');return count},
    async list(){calls.push('list');return Array.from({length:count},(_,index)=>({index,model:'PRIVATE_TEST_ONLY'}))},
    async image(i,opts){
      assert.equal(opts.consent,true);
      calls.push('image');
      const file=new w.Blob(['synthetic'],{type:'image/jpeg'});
      file.i=i;files.add(file);return file;
    },
    async recognize(b,abort){
      assert.equal(abort.aborted,false);assert.equal(files.has(b),false);assert.ok(approved.delete(b));
      calls.push('ocr');return {fields:{},taxEvidence:{model:'PRIVATE_TEST_ONLY',registrationFormat:'003'}};
    }
  };
  w.SnoteRegistrationCatalog={enrich:async data=>({data,derived:{}})};
  w.SnoteRegistrationCrop={
    propose:async file=>file.i===2?null:new w.Blob(['fake crop'],{type:'image/jpeg'}),
    confirmPreview:b=>{approved.add(b);return true}
  };
  for(const name of ['comparison','summary','batch'])w.eval(script('assets/registration-'+name+'.js'));
  if(pair)signal(w,w.opener,origin,'snote-audit-receiver');
  const q=s=>w.document.querySelector(s);
  const check=(el)=>{el.checked=true;el.onchange?.()};
  const review=()=>{
    for(const img of w.document.images){
      Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:600},naturalHeight:{value:500}});
      img.onload();check(img.nextElementSibling.querySelector('input'));
    }
  };
  async function read(){
    await q('#audit-batch').onclick();
    check(q('[data-consent]'));await q('[data-read]').onclick();
  }
  return {w,q,check,review,read,calls,reports,bridge:w.SnoteRegistrationAuditBridge};
}
test('review is unavailable on a preview origin',t=>{
  const a=setup(t,{host:origin});assert.equal(a.q('#audit-batch'),null);assert.deepEqual(a.calls,[]);
});
test('count only on open, then opt in to reads, review every crop, never send unsafe or unselected files',async t=>{
  const {w,q,check,review,calls,reports}=setup(t);
  await q('#audit-batch').onclick();await q('[data-read]').onclick();
  assert.deepEqual(calls,['count']);
  check(q('[data-consent]'));await q('[data-read]').onclick();
  assert.deepEqual(calls,['count','list','image','image','image']);
  assert.equal(w.document.images.length,2);
  assert.equal(q('[data-share]').checked,false);
  assert.equal(q('[data-run]').disabled,true);assert.equal(q('[data-list] input').disabled,true);
  review();q('[data-list] input').checked=false;
  await q('[data-run]').onclick();
  assert.deepEqual(calls.slice(5),['ocr','finish']);assert.deepEqual(reports,[]);
  q('[data-close]').click();assert.equal(w.document.images.length,0);
});
test('blocked when the source count changes, preview is stale, or a crop equals the original',async t=>{
  const a=setup(t);a.bridge.list=async()=>[];await a.read();
  assert.deepEqual(a.calls,['count']);assert.equal(a.q('[data-run]').disabled,true);
  const b=setup(t);b.w.SnoteRegistrationCrop.propose=async file=>file;await b.read();
  assert.equal(b.w.document.images.length,0);assert.equal(b.q('[data-run]').disabled,true);
  const c=setup(t,{count:1});await c.read();c.review();c.q('img').src='blob:changed';
  await c.q('[data-run]').onclick();assert.ok(!c.calls.includes('ocr'));
});
test('sharing requires a matching opener, a fresh opt-in and completion, sends just once',async t=>{
  const a=setup(t,{pair:false});
  signal(a.w,a.w.opener,origin+'.invalid','snote-audit-receiver');
  signal(a.w,{},origin,'snote-audit-receiver');
  await a.read();assert.ok(a.q('[data-share]').disabled);
  const b=setup(t);await b.read();b.review();assert.ok(!b.q('[data-share]').disabled);
  b.check(b.q('[data-share]'));assert.equal(b.reports.length,0);
  const run=b.q('[data-run]');await Promise.all([run.onclick(),run.onclick()]);
  assert.deepEqual(b.calls.slice(5),['ocr','ocr','finish']);assert.equal(b.reports.length,1);
  const {data,to}=b.reports[0];assert.equal(to,origin);
  assert.equal(data.type,'snote-audit-finished');assert.equal(data.summary.processed,2);
  assert.ok(schema.aggregate(data.summary));assert.doesNotMatch(JSON.stringify(data),/PRIVATE|blob:|003/);
  b.q('[data-close]').click();await b.read();assert.equal(b.q('[data-share]').checked,false);
});
test('withdrawal and auth reset suppress statistics, abort the queue and clear images on reset',async t=>{
  for(const reset of [false,true]){
    const a=setup(t);await a.read();a.review();a.check(a.q('[data-share]'));
    const recognize=a.bridge.recognize;
    a.bridge.recognize=async(b,s)=>{
      const res=await recognize(b,s);
      if(reset)a.w.dispatchEvent(new a.w.Event('snote:auth-reset'));
      else a.q('[data-share]').checked=false;
      assert.equal(s.aborted,reset);return res;
    };
    await a.q('[data-run]').onclick();
    assert.equal(a.reports.length,0);assert.equal(a.w.document.images.length,0);
    assert.equal(a.calls.filter(v=>v==='ocr').length,reset?1:2);
  }
});
test('incomplete jobs do not share any counts',async t=>{
  const a=setup(t,{count:5});a.bridge.recognize=async()=>{throw Error('mock')};
  await a.read();a.review();a.check(a.q('[data-share]'));await a.q('[data-run]').onclick();
  assert.equal(a.reports.length,0);assert.match(a.q('output').textContent,/검사 중단/);
});
test('receiver window forwards only the paired production tab summary and never retries',async t=>{
  const w=new JSDOM('<button id="launch"></button><output></output>',{url:origin,runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const posts=[],child={closed:false,postMessage(){}};
  w.open=()=>child;w.fetch=async(url,opt)=>{posts.push([url,opt]);return {status:503}};
  w.eval(script('assets/registration-summary.js'));w.eval(script('scripts/preview/registration-batch.js'));
  w.document.querySelector('button').click();
  const msg={type:'snote-audit-finished',summary:numbers()};
  signal(w,child,prod,msg);signal(w,child,prod,'snote-audit-connected');
  signal(w,{},prod,msg);signal(w,child,origin,msg);
  signal(w,child,prod,{...msg,summary:{...numbers(),text:'private'}});
  assert.equal(posts.length,0);signal(w,child,prod,msg);signal(w,child,prod,msg);
  assert.equal(posts.length,1);assert.equal(posts[0][0],'/batch-summary');
  assert.deepEqual(JSON.parse(posts[0][1].body),numbers());assert.equal(posts[0][1].redirect,'error');
});
test('in-memory handler refuses uploads, extra keys, inconsistent counts, cross-site requests and replay',async()=>{
  const saved=[],receive=handler(origin,body=>saved.push(JSON.parse(body)));
  const send=async(body,url='/batch-summary',headers={})=>{
    let status,read=false;
    const req={method:'POST',url,headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json',...headers},
      async *[Symbol.asyncIterator](){read=true;yield JSON.stringify(body)}};
    await receive(req,{setHeader(){},writeHead(code){status=code},end(){}});
    if(status>=403&&status!==413)assert.equal(read,false);
    return status;
  };
  for(const url of ['/api/ocr','/one-verdict','/upload','/batch-summary?extra'])assert.equal(await send({},url),404);
  assert.equal(await send(numbers(),undefined,{origin:prod}),403);
  assert.equal(await send(numbers(),undefined,{'content-type':'image/jpeg'}),415);
  const bad=numbers();bad.fields[0]=[2,0,0,0,'extra'];
  for(const body of [bad,{...numbers(),id:1},{...numbers(),tax:2},{...numbers(),total:'4'},{...numbers(),failed:1}])
    assert.equal(await send(body),400);
  assert.deepEqual(saved,[]);assert.equal(await send(numbers()),204);assert.equal(await send(numbers()),409);
  assert.deepEqual(saved,[numbers()]);
});
