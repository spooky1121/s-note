'use strict';
// Actual form controller with synthetic fields and vault responses only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('./encar/node_modules/jsdom');
const source=fs.readFileSync(path.join(__dirname,'../assets/login-autofill-form.js'),'utf8');
const PROJECT='https://fixture.supabase.co',MAIL='synthetic@example.invalid',PASS='SyntheticPassword!123';
const clone=x=>x==null?x:structuredClone(x),tick=()=>new Promise(resolve=>setImmediate(resolve));
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
function fixture(){
 const dom=new JSDOM('<form><input id="e"><input id="p" type="password"><input id="c" type="checkbox"></form><p id="n">default note</p>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const form=d.querySelector('form'),email=d.getElementById('e'),password=d.getElementById('p'),checkbox=d.getElementById('c'),note=d.getElementById('n');
 let project=PROJECT,canFill=true,row={email:MAIL,password:PASS},pending=null,saves=[],clears=0,submits=0;
 const vault={async read(){return pending?pending.promise:clone(row);},async save(value){saves.push(clone(value));row=clone(value);return true;},async clear(){clears++;row=null;return true;},async clearMatching(value){if(row?.email.toLowerCase()!==value.toLowerCase())return false;row=null;clears++;return true;},async updateMatching(value){if(row?.email.toLowerCase()!==value.email.toLowerCase())return false;row=clone(value);return true;}};
 w.SnoteLoginAutofill={create({project:value}){assert.equal(value,project);return vault;}};
 form.addEventListener('submit',()=>submits++);w.eval(source);const api=w.SnoteLoginAutofillForm.mount({form,email,password,checkbox,note,context:()=>({project,canFill})});
 return{w,d,form,email,password,checkbox,note,api,saves,vault,get row(){return row;},get clears(){return clears;},get submits(){return submits;},setRow(value){row=value;},setPending(value){pending=value;},setProject(value){project=value;},setCanFill(value){canFill=value;},input(element){element.dispatchEvent(new w.Event('input',{bubbles:true}));},check(value){checkbox.checked=value;checkbox.dispatchEvent(new w.Event('change',{bubbles:true}));},close(){dom.window.close();}};
}

test('persistent prefill is masked, never submits, explicit uncheck clears stored+prefilled password',async t=>{
  const f=fixture();t.after(()=>f.close());assert.equal(await f.api.restore(),true);assert.equal(f.email.value,MAIL);assert.equal(f.password.value,PASS);assert.equal(f.password.type,'password');assert.equal(f.checkbox.checked,true);assert.equal(f.submits,0);f.check(false);await tick();assert.equal(f.row,null);assert.equal(f.password.value,'');assert.equal(f.email.value,MAIL);
});

for(const change of['typing','check','project','hidden','detach','visible-password'])test('stale read blocked: '+change,async t=>{
  const f=fixture(),held=defer();t.after(()=>f.close());f.setPending(held);const read=f.api.restore();
  if(change==='typing'){f.email.value='other@example.invalid';f.input(f.email);}if(change==='check')f.check(false);if(change==='project')f.setProject('https://other.supabase.co');if(change==='hidden')f.setCanFill(false);if(change==='detach')f.form.remove();if(change==='visible-password')f.password.type='text';
  held.resolve({email:MAIL,password:PASS});assert.equal(await read,false);assert.equal(f.password.value,'');assert.equal(f.submits,0);
});

test('different recovered/typed account is never overwritten',async t=>{
  const f=fixture();t.after(()=>f.close());f.email.value='recovered@example.invalid';assert.equal(await f.api.restore(),false);assert.equal(f.password.value,'');assert.equal(f.email.value,'recovered@example.invalid');
});

test('changing autofilled identity removes old account password from input',async t=>{
  const f=fixture();t.after(()=>f.close());await f.api.restore();f.email.value='other@example.invalid';f.input(f.email);assert.equal(f.password.value,'');assert.equal(f.row.password,PASS);
});

test('only verified opaque-current login attempt saves',async t=>{
  const f=fixture();t.after(()=>f.close());f.email.value=MAIL;f.password.value=PASS;f.check(true);const attempt=f.api.begin();assert.deepEqual(Object.keys(attempt),['attempt']);assert.equal(await f.api.verified(attempt,{email:MAIL,password:PASS,remember:true}),true);assert.equal(f.saves.length,1);assert.equal(f.submits,0);
});

test('microtask-dispatch rechecks cancellation before any vault write',async t=>{
  const f=fixture();t.after(()=>f.close());f.email.value=MAIL;f.password.value=PASS;f.check(true);const attempt=f.api.begin();const save=f.api.verified(attempt,{email:MAIL,password:PASS,remember:true});f.api.cancel(attempt);assert.equal(await save,false);assert.equal(f.saves.length,0);
});

for(const change of['typing','uncheck','new-attempt','cancel','project'])test('stale successful-Auth save blocked: '+change,async t=>{
  const f=fixture();t.after(()=>f.close());f.email.value=MAIL;f.password.value=PASS;f.check(true);const attempt=f.api.begin();
  if(change==='typing'){f.password.value='manual replacement';f.input(f.password);}if(change==='uncheck')f.check(false);if(change==='new-attempt')f.api.begin();if(change==='cancel')f.api.cancel(attempt);if(change==='project')f.setProject('https://other.supabase.co');
  assert.equal(await f.api.verified(attempt,{email:MAIL,password:PASS,remember:true}),false);assert.equal(f.saves.length,0);
});

test('password changes/reset only target matching remembered account and never revive cleared consent',async t=>{
  const f=fixture();t.after(()=>f.close());assert.equal(await f.api.forget('other@example.invalid'),false);assert.equal(f.row.password,PASS);assert.equal(await f.api.passwordChanged('other@example.invalid','OtherNewPassword'),false);assert.equal(f.row.password,PASS);assert.equal(await f.api.passwordChanged(MAIL,'NewSyntheticPassword!'),true);assert.equal(f.row.password,'NewSyntheticPassword!');assert.equal(await f.api.forget(MAIL),true);assert.equal(f.row,null);assert.equal(await f.api.passwordChanged(MAIL,'DoNotRevive'),false);assert.equal(f.row,null);
});

test('uncheck preserves independently typed password',async t=>{
  const f=fixture();t.after(()=>f.close());await f.api.restore();f.password.value='ManualPassword';f.input(f.password);f.check(false);await tick();assert.equal(f.password.value,'ManualPassword');assert.equal(f.row,null);
});

test('failed credential deletion retains explicit non-secret opt-out and blocks future fill',async t=>{
  const f=fixture();t.after(()=>f.close());await f.api.restore();f.vault.clear=async()=>false;f.check(false);await tick();assert.equal(f.row.password,PASS);assert.equal(f.password.value,'');assert.equal(await f.api.restore(),false);assert.match(f.note.textContent,/삭제를 확인하지 못했습니다/);const raw=[...Array(f.w.localStorage.length)].map((_,i)=>f.w.localStorage.getItem(f.w.localStorage.key(i))).join('');assert(!raw.includes(MAIL)&&!raw.includes(PASS));
});

test('external opt-out invalidates a pending fill even without a storage event',async t=>{
  const f=fixture(),held=defer();t.after(()=>f.close());f.setPending(held);const read=f.api.restore();f.w.localStorage.setItem('snote-login-autofill-choice:v1:'+encodeURIComponent(PROJECT),JSON.stringify({version:1,enabled:false,revision:'other-tab'}));held.resolve({email:MAIL,password:PASS});assert.equal(await read,false);assert.equal(f.password.value,'');
});

test('late verified save cannot reenable an intervening explicit opt-out',async t=>{
  const f=fixture(),held=defer();t.after(()=>f.close());f.email.value=MAIL;f.password.value=PASS;f.check(true);f.vault.save=async()=>{await held.promise;return true;};const token=f.api.begin(),save=f.api.verified(token,{email:MAIL,password:PASS,remember:true});await tick();f.check(false);await tick();held.resolve();assert.equal(await save,false);const choice=JSON.parse(f.w.localStorage.getItem('snote-login-autofill-choice:v1:'+encodeURIComponent(PROJECT)));assert.equal(choice.enabled,false);assert.equal(await f.api.restore(),false);
});

test('simultaneous flag/deletion failure is reported honestly',async t=>{
  const f=fixture();t.after(()=>f.close());await f.api.restore();f.vault.clear=async()=>false;const prototype=Object.getPrototypeOf(f.w.localStorage),original=prototype.setItem;prototype.setItem=function(){throw Error('synthetic storage denied');};f.check(false);await tick();assert.match(f.note.textContent,/해제를 확인하지 못했습니다/);assert.equal(f.row.password,PASS);prototype.setItem=original;
});
