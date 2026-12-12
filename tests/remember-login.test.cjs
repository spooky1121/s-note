const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {create,hourMilliseconds:HOUR}=require('../assets/remember-login.js');
const PROJECT='https://restore-fixture.supabase.co',USER='11111111-1111-4111-8111-111111111111',SID='22222222-2222-4222-8222-222222222222',OTHER='33333333-3333-4333-8333-333333333333',START=1796472000000;
const source=fs.readFileSync(require('node:path').join(__dirname,'../snote-app-cloud.js'),'utf8');
const between=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);};
const autoSource=between('async function snote95AutoRestore(){','\nconst config=publicDefault');
const loginSource=between('async function doSignIn(','\nasync function afterOnboard(');
const session=(user=USER,sid=SID,iat=1)=>({user:{id:user},access_token:'header.'+Buffer.from(JSON.stringify({sub:user,session_id:sid,iat})).toString('base64url')+'.signature',refresh_token:'synthetic-refresh-token'});
function fixture(){
 let clock=START,sequence=0;const values=new Map(),removed=[];
 const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>{removed.push(key);values.delete(key);}};
 const options={project:PROJECT,storage,now:()=>clock,randomId:()=>String(++sequence).padStart(8,'0')+'-0000-4000-8000-000000000001'};
 const api=create(options);
 return{api,storage,values,removed,now:()=>clock,at:value=>{clock=value;},reload:()=>create(options),issue(value=session(),enabled=true){const attempt=api.begin();assert(attempt);assert.equal(api.commit(attempt,value,enabled),true);return api.capture();}};
}
function autoHarness(f,{saved=session(),verified=USER,onGetUser,helper=true}={}){
 const calls=[],messages=[],S={ready:false,busy:false,user:null},client={auth:{
  async getSession(){calls.push('session');return{data:{session:saved},error:null};},
  async getUser(token){calls.push(['user',token]);await onGetUser?.();return{data:{user:verified?{id:verified}:null},error:null};}
 }};
 const run=new Function('S','window','config','snote95Remember','snote95RememberRestore','snote352OAuthReturn','snote352RememberGoogleNotice','requireAuthClient','hydrateWorkspace','msg','console',autoSource+';return snote95AutoRestore;')(
  S,{location:{href:'https://s-note.kr/'}}, {url:PROJECT},()=>true,()=>helper?f.api:null,()=>null,()=>{},async()=>{calls.push('client');return client;},async password=>{calls.push(['hydrate',password,S.user.id]);},value=>messages.push(value),{warn:()=>{}}
 );
 return{run,calls,messages,S,client,setSession:value=>{saved=value;}};
}
function loginHarness(f,{remember=true,helper=true,authError=null,authSession=session(),clientGate=null}={}){
 let oauthClears=0;const S={busy:false,rpcConfig:{url:PROJECT},company:{id:'fixture-company'}},calls=[],messages=[];
 const elements={'zc-cloud-email':{value:'fixture@example.test'},'zc-cloud-password':{value:'synthetic-password'},'snote95-remember':{checked:remember},'zc-cloud-submit':{disabled:false}};
 const client={auth:{async signInWithPassword(){calls.push('signin');return{data:{user:authSession.user,session:authSession},error:authError};}}};
 const run=new Function('S','window','byId','localStorage','snote95RememberKey','snote95RememberRestore','snote352OAuthReturn','snote352RememberGoogleNotice','snote352ClearOAuthReturn','requireAuthClient','hydrateWorkspace','msg','fail','errMsg','snoteSetPasswordVisibility','snote312LoginAutofill',loginSource+';return doSignIn;')(
  S,{},id=>elements[id],f.storage,'snote95-remember-login',()=>helper?f.api:null,()=>null,()=>{},()=>{oauthClears++;},async()=>{if(clientGate)await clientGate;return client;},async()=>{calls.push('hydrate');},value=>messages.push(value),()=>calls.push('failure'),()=>'',()=>{},null
 );
 return{run,S,calls,messages,elements,get oauthClears(){return oauthClears;}};
}

test('an explicit checked sign-in creates only a project/user/session bound one-hour marker',()=>{
 const f=fixture(),record=f.issue();assert.deepEqual(record,{version:1,project:PROJECT,userId:USER,sessionId:SID,issuedAt:START,expiresAt:START+HOUR});
 assert.deepEqual([...f.values.keys()],[f.api.key]);assert(!JSON.stringify(record).includes('token'));assert(!JSON.stringify(record).includes('password'));
 assert.equal(f.api.matches(record,session()),true);assert.equal(f.api.matches(record,session(USER,OTHER)),false);assert.equal(f.api.matches(record,session(OTHER,SID)),false);
});
test('59:59 remains eligible; exactly one hour denies restoration without touching SDK credentials',()=>{
 const f=fixture(),record=f.issue();f.storage.setItem('sb-restore-fixture-auth-token','sdk-token');f.storage.setItem('snote95-remember-login','1');
 f.at(START+HOUR-1);assert.equal(f.api.matches(record,session()),true);f.at(START+HOUR);assert.equal(f.api.capture(),null);assert.equal(f.api.matches(record,session()),false);
 assert.equal(f.storage.getItem('sb-restore-fixture-auth-token'),'sdk-token');assert.equal(f.storage.getItem('snote95-remember-login'),'1');assert.equal(f.storage.getItem(f.api.key),JSON.stringify(record));
});
test('reloads, refresh tokens and repeated reads cannot slide the one-hour deadline',()=>{
 const f=fixture(),record=f.issue();f.at(START+1200000);const restored=f.reload();for(let i=0;i<4;i++)assert.equal(restored.matches(record,session(USER,SID,900+i)),true);
 assert.deepEqual(restored.capture(),record);f.at(START+HOUR);assert.equal(restored.capture(),null);
});
test('legacy, malformed, future, foreign and extended markers are rejected',()=>{
 const f=fixture();f.storage.setItem('snote95-remember-login','1');assert.equal(f.api.capture(),null);
 const valid=f.issue();
 for(const value of ['bad-json',JSON.stringify({...valid,version:2}),JSON.stringify({...valid,issuedAt:START+1,expiresAt:START+HOUR+1}),JSON.stringify({...valid,expiresAt:START+HOUR+1}),JSON.stringify({...valid,project:'https://other.supabase.co'}),JSON.stringify({...valid,sessionId:'not-a-session'}),JSON.stringify({...valid,extra:'unexpected'})]){f.storage.setItem(f.api.key,value);assert.equal(f.api.capture(),null);}
});
test('failed login cancels only its pending intent and does not renew an earlier valid marker',()=>{
 const f=fixture(),before=f.issue();f.at(START+100000);const pending=f.api.begin();assert.equal(f.api.capture(),null);f.api.cancel(pending);assert.deepEqual(f.api.capture(),before);
 assert.equal(f.api.commit(pending,session(),true),false);assert.deepEqual(f.api.capture(),before);
});
test('late or failed older attempts cannot overwrite or remove a newer successful marker',()=>{
 const f=fixture(),old=f.api.begin(),fresh=f.api.begin();assert.equal(f.api.commit(fresh,session(OTHER,OTHER),true),true);const expected=f.api.capture();
 assert.equal(f.api.commit(old,session(),true),false);assert.equal(f.api.commit(old,session(),false),false);f.api.cancel(old);assert.deepEqual(f.api.capture(),expected);
});
test('a successful unchecked login clears the restore marker without signing out or deleting tokens',()=>{
 const f=fixture();f.issue();f.storage.setItem('sb-restore-fixture-auth-token','active-sdk-session');const attempt=f.api.begin();assert.equal(f.api.commit(attempt,session(),false),true);assert.equal(f.api.capture(),null);assert.equal(f.storage.getItem('sb-restore-fixture-auth-token'),'active-sdk-session');
});
test('blocked marker storage and invalid SDK identities fail closed without throwing',()=>{
 const f=fixture();for(const value of [{},session(USER,'bad'),{...session(),user:{id:OTHER}}]){const attempt=f.api.begin();assert.equal(f.api.commit(attempt,value,true),false);assert.equal(f.api.capture(),null);}
 const blocked=create({project:PROJECT,storage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}}});assert.equal(blocked.begin(),null);assert.equal(blocked.commit(null,session(),true),false);assert.equal(blocked.capture(),null);
});
test('actual automatic restore rejects a missing or expired marker before SDK initialization',async()=>{
 for(const expired of [false,true]){const f=fixture();if(expired){f.issue();f.at(START+HOUR);}const h=autoHarness(f);await h.run();assert.deepEqual(h.calls,[]);assert.equal(h.S.user,null);assert.equal(h.S.busy,false);}
 const f=fixture();f.issue();const h=autoHarness(f,{helper:false});await h.run();assert.deepEqual(h.calls,[]);
});
test('actual automatic restore verifies the pinned Auth user and preserves the original deadline',async()=>{
 const f=fixture(),record=f.issue();f.at(START+HOUR-1);const h=autoHarness(f,{saved:session(USER,SID,999)});await h.run();assert.deepEqual(h.calls.map(x=>Array.isArray(x)?x[0]:x),['client','session','user','session','hydrate']);assert.equal(h.calls[2][1],session(USER,SID,999).access_token);assert.equal(h.S.user.id,USER);assert.deepEqual(f.api.capture(),record);assert.equal(h.S.busy,false);
});
test('wrong sessions, a rejected verified user, and expiry during Auth verification cannot enter the workspace',async()=>{
 for(const options of [{saved:session(USER,OTHER)},{verified:OTHER},{verified:null}]){const f=fixture();f.issue();const h=autoHarness(f,options);await h.run();assert(!h.calls.some(x=>Array.isArray(x)&&x[0]==='hydrate'));assert.equal(h.S.user,null);}
 const f=fixture();f.issue();const h=autoHarness(f,{onGetUser:()=>f.at(START+HOUR)});await h.run();assert(!h.calls.some(x=>Array.isArray(x)&&x[0]==='hydrate'));assert.equal(h.S.user,null);
});
test('a newer login during verified restoration cannot hydrate the previous actor',async()=>{
 const f=fixture();f.issue();const h=autoHarness(f,{onGetUser:()=>{f.api.commit(f.api.begin(),session(OTHER,OTHER),true);h.setSession(session(OTHER,OTHER));}});await h.run();assert.equal(h.S.user,null);assert(!h.calls.some(x=>Array.isArray(x)&&x[0]==='hydrate'));assert.equal(f.api.capture().userId,OTHER);
});
test('actual explicit login commits the restore clock only after Auth success',async()=>{
 const f=fixture(),h=loginHarness(f);await h.run();assert.deepEqual(h.calls,['signin','hydrate']);assert.equal(f.api.capture().issuedAt,START);assert.equal(h.S.busy,false);assert.equal(h.elements['zc-cloud-password'].value,'');
 const before=f.api.capture();f.at(START+10000);const failed=loginHarness(f,{authError:{code:'invalid_credentials'}});await failed.run();assert.deepEqual(f.api.capture(),before);assert(!failed.calls.includes('hydrate'));
});
test('manual login remains usable without the optional restore helper and without a marker write',async()=>{
 const f=fixture(),missing=loginHarness(f,{helper:false});await missing.run();assert.deepEqual(missing.calls,['signin','hydrate']);assert.equal(f.api.capture(),null);
 const write=f.storage.setItem;f.storage.setItem=(key,value)=>{if(key.startsWith('snote-remember-login:'))throw Error('marker storage blocked');write(key,value);};
 const blocked=loginHarness(f);await blocked.run();assert.deepEqual(blocked.calls,['signin','hydrate']);assert.equal(f.api.capture(),null);
});
test('actual unchecked explicit login removes only the restore marker and keeps manual login working',async()=>{
 const f=fixture();f.issue();f.storage.setItem('sb-restore-fixture-auth-token','sdk');const h=loginHarness(f,{remember:false});await h.run();assert.deepEqual(h.calls,['signin','hydrate']);assert.equal(h.oauthClears,1);assert.equal(f.api.capture(),null);assert.equal(f.storage.getItem('snote95-remember-login'),'0');assert.equal(f.storage.getItem('sb-restore-fixture-auth-token'),'sdk');
});
test('an older submit with delayed client initialization cannot replace a newer completed restore marker',async()=>{
 const f=fixture();let release;const delayed=new Promise(resolve=>{release=resolve;});
 const older=loginHarness(f,{clientGate:delayed}),pending=older.run();
 const newer=loginHarness(f,{authSession:session(OTHER,OTHER)});await newer.run();const marker=f.api.capture();assert.equal(marker.userId,OTHER);
 release();await pending;assert.deepEqual(f.api.capture(),marker);assert.equal(older.S.user.id,USER,'Independent manual Auth success remains usable without changing the newer restore marker');
});
