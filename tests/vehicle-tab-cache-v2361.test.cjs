'use strict';
// v2.361: two tabs of one browser share the vehicle/cover cache. Each synthetic tab
// runs the shipped Storage hook and flush in its own VM context against one offline
// CAS row. No credentials, real accounts, network or production data are used.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const html=require('./source-page.cjs').readSourcePage(path.resolve(__dirname,'../index.html'));
const between=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const source=between('const originalSet=Storage.prototype.setItem;','async function ensureConnection(');
const scrub=between('function scrub(o){','function cleanCustomer(');
const clone=value=>JSON.parse(JSON.stringify(value));
const COMPANY='company-synthetic',OWNER='owner-synthetic';
const car=(id,extra={})=>({id,status:'판매중',plate:'00가'+id.padStart(4,'0'),...extra});

function browser({dataset='cars',initial=[car('1')],revision=3}={}){
 let readHook=null;const values=new Map(),row={company_id:COMPANY,dataset,owner_id:OWNER,payload:clone(initial),revision},calls=[];
 const STORAGE=dataset+'-'+OWNER,KEY=dataset+':'+OWNER;
 values.set(STORAGE,JSON.stringify(initial));
 function tab(name){
  class Storage{getItem(k){const value=values.get(k)??null;return readHook?readHook(k,value):value;}setItem(k,v){values.set(k,String(v));}removeItem(k){values.delete(k);}}
  const storage=new Storage(),alerts=[],failures=[],statuses=[];
  const S={client:null,user:{id:'actor-synthetic'},company:{id:COMPANY},ready:true,loading:false,revisions:new Map([[KEY,revision]]),queue:new Set(),saving:false,conflict:false};
  S.client={from(){const filters={};return {select(){return this;},eq(k,v){filters[k]=v;return this;},async maybeSingle(){return {data:clone(row),error:null};}};},
   async rpc(rpcName,args){calls.push({tab:name,expected:args.p_expected,payload:clone(args.p_payload)});if(args.p_expected!==row.revision)return {error:{message:'CONFLICT'}};row.payload=clone(args.p_payload);row.revision++;return {data:row.revision,error:null};}};
  const context={S,snoteOwnershipAllowed:()=>true,Storage,localStorage:storage,LEGACY:{},ownerAlias:value=>value,cloudKey:(ds,owner)=>ds+':'+owner,
   storageKey:()=>STORAGE,toEntry:k=>k===STORAGE?{ds:dataset,owner:OWNER}:null,isShared:()=>false,defaultBody:()=>dataset==='cars'?'[]':'{}',parsePayload:JSON.parse,
   showStatus:value=>statuses.push(value),errMsg:error=>String(error?.message||error),fail:error=>failures.push(error.message),window:{snoteAlert:async value=>{alerts.push(value);return true;}},
   setTimeout:()=>1,clearTimeout(){}};
  vm.createContext(context);vm.runInContext(scrub+source,context);
  return {name,S,alerts,failures,statuses,context,write:payload=>storage.setItem(STORAGE,JSON.stringify(payload)),flush:()=>context.flush(),
   epoch:()=>vm.runInContext('cloudWriteEpoch++;cloudPendingWrites.clear();',context)};
 }
 return {row,calls,values,STORAGE,KEY,tab,setReadHook:hook=>{readHook=hook;}};
}

test('another tab replacing the shared cache before flush stops this tab instead of sending the other tab text',async()=>{
 const b=browser(),A=b.tab('A'),B=b.tab('B');
 A.write([car('1',{memo:'A edit'})]);
 B.write([car('1'),car('2',{memo:'B edit'})]);
 const first=await A.flush();
 assert.equal(first.ok,false);assert.equal(A.S.conflict,true);
 assert.equal(b.calls.length,0,'tab A sent nothing and cannot report the shared text as its own save');
 assert.match(A.alerts[0],/같은 브라우저의 다른 탭/);assert.equal(A.statuses.includes('● 모든 변경사항 서버 저장 완료'),false);
 assert.equal(A.S.queue.size,1,'the unsent edit stays visible as unsaved');
 const second=await B.flush();
 assert.equal(second.ok,true);assert.deepEqual(b.row.payload,[car('1'),car('2',{memo:'B edit'})]);assert.equal(b.row.revision,4);
 assert.equal((await A.flush()).ok,false,'the conflicted tab stays stopped until it reloads');
 assert.equal(b.calls.length,1);
});

test('the guard applies to covers and the newer write of the same tab is still sent',async()=>{
 const b=browser({dataset:'covers',initial:{a:{memo:''}}}),A=b.tab('A'),B=b.tab('B');
 A.write({a:{memo:'A first'}});B.write({a:{memo:'B'}});
 assert.equal((await A.flush()).ok,false);
 const c=browser(),X=c.tab('X'),Y=c.tab('Y');
 X.write([car('1',{memo:'X first'})]);Y.write([car('1',{memo:'Y'})]);X.write([car('1',{memo:'X rewrote after Y'})]);
 assert.equal((await X.flush()).ok,true,'a later own write is this tab\'s intent');
 assert.deepEqual(c.row.payload,[car('1',{memo:'X rewrote after Y'})]);
});

test('single-tab saving, revisions and lost-tab-free retries are unchanged',async()=>{
 const b=browser(),A=b.tab('A');
 A.write([car('1',{memo:'one'})]);assert.equal((await A.flush()).ok,true);
 A.write([car('1',{memo:'two'})]);assert.equal((await A.flush()).ok,true);
 assert.deepEqual(b.calls.map(call=>call.expected),[3,4]);assert.equal(A.S.conflict,false);assert.equal(A.alerts.length,0);
});

test('an acknowledged write is settled so a later cache change by another tab does not block an unrelated flush',async()=>{
 const b=browser(),A=b.tab('A'),B=b.tab('B');
 A.write([car('1',{memo:'A saved'})]);assert.equal((await A.flush()).ok,true);
 B.write([car('1',{memo:'A saved'}),car('3')]);
 // A has nothing queued for this dataset; a requeue without a new A write is not a tab conflict.
 A.S.queue.add(b.KEY);A.S.revisions.set(b.KEY,4);
 assert.equal((await A.flush()).ok,true);assert.equal(A.alerts.length,0);
});

test('reload or account change retires the remembered text by epoch; stale entries never raise a conflict',async()=>{
 const b=browser(),A=b.tab('A'),B=b.tab('B');
 A.write([car('1',{memo:'A'})]);B.write([car('1',{memo:'B'})]);
 A.epoch();A.S.revisions.set(b.KEY,3);
 assert.equal((await A.flush()).ok,true,'after reload the canonical cache is the tab state');
 assert.deepEqual(b.row.payload,[car('1',{memo:'B'})]);
 const cloud=require('node:fs').readFileSync(path.resolve(__dirname,'../snote-app-cloud.js'),'utf8');
 const restore=cloud.slice(cloud.indexOf('async function restoreDatasets('));
 assert.match(restore,/cloudWriteEpoch\+\+;cloudPendingWrites\.clear\(\)/,'restore advances the epoch that retires remembered tab text');
 assert.match(cloud,/S\.ready=false;snote315StopLiveSync\(\);cloudWriteEpoch\+\+;/,'idle sign-out advances the epoch');
});

test('server-side revision comparison and lost-ACK recovery still apply after the tab check',async()=>{
 const b=browser(),A=b.tab('A');
 b.row.revision=9;b.row.payload=[car('1',{memo:'other device'})];
 A.write([car('1',{memo:'A'})]);
 assert.equal((await A.flush()).ok,false);assert.equal(A.S.conflict,true);
 assert.match(A.alerts[0],/다른 기기/,'a real server conflict keeps its existing message');
 assert.deepEqual(b.row.payload,[car('1',{memo:'other device'})]);
});

test('review ④: the text chosen for sending is itself compared, not a second cache read',async()=>{
 const b=browser(),A=b.tab('A'),B=b.tab('B');
 A.write([car('1',{memo:'A edit'})]);const own=b.values.get(b.STORAGE);
 B.write([car('1',{memo:'B edit'})]);
 // The first read returns B's text; the cache then changes back so a second read would see A's text.
 let reads=0;b.setReadHook((key,value)=>{if(key===b.STORAGE&&reads++===0){b.values.set(b.STORAGE,own);}return value;});
 assert.equal((await A.flush()).ok,false);
 assert.equal(b.calls.length,0,'B text read for sending is never sent as A save');
 assert.match(A.alerts[0],/같은 브라우저의 다른 탭/);
});
