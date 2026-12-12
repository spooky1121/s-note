'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Login=require('../assets/remember-login.js');
const PROJECT='https://return-fixture.supabase.co',OWNER='11111111-1111-4111-8111-111111111111',SID='22222222-2222-4222-8222-222222222222',OTHER='33333333-3333-4333-8333-333333333333',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',START=1796472000000;
const AUTH='https://accounts.google.com/o/oauth2/v2/auth?response_type=code&redirect_uri='+encodeURIComponent('https://s-note.kr/api/google-calendar-callback')+'&state='+'A'.repeat(43),RETURN='https://s-note.kr/?google_calendar=unavailable';
const session=(user=OWNER,sid=SID)=>({user:{id:user},access_token:'header.'+Buffer.from(JSON.stringify({sub:user,session_id:sid})).toString('base64url')+'.signature',refresh_token:'synthetic-refresh'});
function fixture(){let clock=START;const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)},options={project:PROJECT,storage,now:()=>clock},api=Login.createOAuthReturn(options);return{api,values,storage,at:t=>{clock=t;},now:()=>clock,reload:()=>Login.createOAuthReturn(options),issue(deadline=START+1800000){assert.equal(api.issue(session(),AUTH,{companyId:COMPANY,idleDeadline:deadline}),true);return JSON.parse(values.get(api.key));}};}
const source=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8'),auto=source.slice(source.indexOf('async function snote95AutoRestore(){'),source.indexOf('\nconst config=publicDefault'));
function startup(f,{remember=false,url=RETURN,saved=session(),verified=OWNER,onUser,onHydrate}={}){
 const calls=[],S={ready:false,busy:false,user:null,company:null},client={auth:{async getSession(){calls.push('getSession');return{data:{session:saved},error:null};},async getUser(){calls.push('getUser');await onUser?.();return{data:{user:verified?{id:verified}:null},error:null};}}};
 const memory=Login.create({project:PROJECT,storage:f.storage,now:f.now,randomId:()=>OTHER});
 const win={location:{href:url},snoteOpenGoogleCalendarSettings:()=>calls.push('openGoogle')};
 const run=new Function('S','window','config','snote352OAuthReturn','snote352RememberGoogleNotice','snote95Remember','snote95RememberRestore','requireAuthClient','hydrateWorkspace','msg','console',auto+';return snote95AutoRestore;')(S,win,{url:PROJECT},()=>f.api,()=>{},()=>remember,()=>memory,async()=>{S.client=client;return client;},async(password,guard)=>{calls.push(['hydrate',password]);assert.equal(password,'');S.company={id:COMPANY};await onHydrate?.(S,guard);if(guard&&guard()!==true)throw Error('CONTEXT_CHANGED');S.ready=true;},()=>{}, {warn:()=>{}});
 return{run,calls,S,memory,setSession:value=>{saved=value;}};
}
test('OAuth continuation is only seven bounded identity fields, never credentials or ordinary remembered login',()=>{
 const f=fixture(),record=f.issue();assert.deepEqual(record,{version:1,project:PROJECT,userId:OWNER,sessionId:SID,companyId:COMPANY,issuedAt:START,expiresAt:START+600000});assert.deepEqual([...f.values.keys()],[f.api.key]);assert(!JSON.stringify(record).includes('token'));assert(!JSON.stringify(record).includes('password'));assert.equal(Login.oauthReturnMilliseconds,600000);
});
test('canonical explicit OAuth response_type, redirect, state and live idle deadline are required before mint',()=>{
 for(const url of ['https://attacker.invalid/',AUTH.replace('accounts.google.com','accounts.google.com.attacker.invalid'),AUTH.replace('response_type=code','response_type=token'),AUTH.replace('state='+ 'A'.repeat(43),'state=short'),AUTH.replace(encodeURIComponent('/api/google-calendar-callback'),encodeURIComponent('/wrong')),AUTH+'#fragment']){const f=fixture();assert.equal(f.api.issue(session(),url,{companyId:COMPANY,idleDeadline:START+10000}),false);assert.equal(f.values.size,0,url);}
 for(const deadline of [undefined,START,START-1,NaN]){const f=fixture();assert.equal(f.api.issue(session(),AUTH,{companyId:COMPANY,idleDeadline:deadline}),false);}
});
test('one-shot is consumed before async work and cannot replay in another bootstrap',()=>{
 const f=fixture();f.issue();const captured=f.api.consume(RETURN);assert(captured);assert.equal(f.values.size,0);assert.equal(f.api.matches(captured,session()),true);assert.equal(f.reload().consume(RETURN),null);assert.equal(f.api.consume(RETURN),null);assert.equal(f.api.matches(captured,session()),false);
});
test('only a canonical root return flag can consume a stored continuation',()=>{
 for(const url of ['https://s-note.kr/','https://s-note.kr/?google_calendar=forged','https://s-note.kr/wrong?google_calendar=connected','https://s-note.kr.attacker.invalid/?google_calendar=connected','http://s-note.kr/?google_calendar=connected']){const f=fixture();f.issue();assert.equal(f.api.consume(url),null);assert.equal(f.values.size,0);}
 for(const flag of ['connected','cancelled','unavailable']){const f=fixture();f.issue();assert(f.api.consume('https://s-note.kr/?google_calendar='+flag));}
});
test('ten-minute and existing shorter idle deadlines are exact and never slide',()=>{
 for(const cap of [300000,600000]){const f=fixture(),record=f.issue(START+cap);assert.equal(record.expiresAt,START+cap);f.at(START+cap-1);const candidate=f.api.consume(RETURN);assert(f.api.matches(candidate,session()));f.at(START+cap);assert.equal(f.api.matches(candidate,session()),false);}
 const f=fixture();f.issue();f.at(START+600000);assert.equal(f.api.consume(RETURN),null);
});
test('malformed, future, extended and foreign records fail closed',()=>{
 const f=fixture(),record=f.issue();for(const raw of ['bad',JSON.stringify({...record,issuedAt:START+1}),JSON.stringify({...record,expiresAt:START+600001}),JSON.stringify({...record,project:'https://other.supabase.co'}),JSON.stringify({...record,password:'no'}),JSON.stringify({...record,companyId:'invalid'})]){f.storage.setItem(f.api.key,raw);assert.equal(f.api.consume(RETURN),null);}
});
test('identity refresh is allowed but changed actor, session or signout cancels the pending or active continuation',()=>{
 const f=fixture();f.issue();f.api.observe(session());const captured=f.api.consume(RETURN);assert(f.api.matches(captured,{...session(),access_token:session().access_token}));assert.equal(f.api.matches(captured,session(OWNER,OTHER)),false);f.api.observe(session(OTHER,OTHER));assert.equal(f.api.matches(captured,session()),false);
 const g=fixture();g.issue();g.api.observe(null);assert.equal(g.api.consume(RETURN),null);
});
test('blocked marker writing or removal cannot silently authorize a reusable continuation',()=>{
 const f=fixture();f.storage.setItem=()=>{throw Error('storage blocked');};assert.equal(f.api.issue(session(),AUTH,{companyId:COMPANY,idleDeadline:START+10000}),false);
 const g=fixture();g.issue();g.storage.removeItem=()=>{throw Error('storage blocked');};assert.equal(g.api.consume(RETURN),null);
});
test('a query with existing SDK credentials but no issued marker does not auto-login unchecked users',async()=>{
 const f=fixture(),h=startup(f);await h.run();assert.deepEqual(h.calls,[]);assert.equal(h.S.user,null);assert.equal(h.S.ready,false);
});
test('unchecked OAuth return validates Auth then hydrates password-free and opens only its own Google settings',async()=>{
 const f=fixture();f.issue();const h=startup(f);await h.run();assert.deepEqual(h.calls,['getSession','getUser','getSession',['hydrate',''],'openGoogle']);assert.equal(h.S.user.id,OWNER);assert.equal(h.S.ready,true);assert.equal(f.values.size,0);assert.equal(h.memory.capture(),null);const reload=startup(f);await reload.run();assert.equal(reload.S.user,null);
});
test('OAuth restoration does not reset or extend the ordinary one-hour remember marker',async()=>{
 const f=fixture(),h=startup(f,{remember:true}),attempt=h.memory.begin();assert(h.memory.commit(attempt,session(),true));const before=h.memory.capture();f.issue();f.at(START+120000);await h.run();assert.deepEqual(h.memory.capture(),before);assert.equal(before.expiresAt,START+3600000);
});
test('revoked Auth, changed SDK session and manual-login cancellation prevent hydration',async()=>{
 for(const kind of ['revoked','changed','cancelled']){const f=fixture();f.issue();let h;h=startup(f,{verified:kind==='revoked'?null:OWNER,onUser:()=>{if(kind==='changed')h.setSession(session(OWNER,OTHER));if(kind==='cancelled')f.api.clear();}});await h.run();assert.equal(h.S.ready,false);assert(!h.calls.some(x=>Array.isArray(x)&&x[0]==='hydrate'));assert.equal(f.values.size,0);}
});
test('company context drift or deadline expiry during hydration does not enter the workspace',async()=>{
 for(const kind of ['company','deadline']){const f=fixture();f.issue();const h=startup(f,{onHydrate:async S=>{if(kind==='company')S.company={id:OTHER};else f.at(START+600000);}});await h.run();assert.equal(h.S.ready,false);assert(!h.calls.includes('openGoogle'));assert.equal(f.values.size,0);}
});

test('return notice retains only canonical enum result/reason, never OAuth query data',()=>{
 const f=fixture(),known=f.api.notice(RETURN+'&google_calendar_error=GOOGLE_PERMISSION_REQUIRED&code=raw-code&state=raw-state');assert.deepEqual(known,{result:'unavailable',errorCode:'GOOGLE_PERMISSION_REQUIRED'});assert.equal(JSON.stringify(known).includes('raw'),false);assert.deepEqual(f.api.notice(RETURN+'&google_calendar_error=unknown-raw-secret'),{result:'unavailable',errorCode:''});assert.equal(f.api.notice(RETURN+'&google_calendar=connected'),null);assert.equal(f.api.notice('https://attacker.invalid/?google_calendar=connected'),null);
});
