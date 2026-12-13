'use strict';
// Execute only the calendar bridge section of the real cloud client with synthetic identities/HTTP replies.
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
const OWNER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const source=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8'),section=source.slice(source.indexOf('// Personal schedules use their own verified identity'),source.indexOf('// Personal calendars never consume company-wide'));
const ReturnLogin=require('../assets/remember-login.js'),SID='33333333-3333-4333-8333-333333333333';
const AUTH_URL='https://accounts.google.com/o/oauth2/v2/auth?response_type=code&redirect_uri='+encodeURIComponent('https://s-note.kr/api/google-calendar-callback')+'&state='+'A'.repeat(43);
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
function fixture(){
 const f={calls:[],reply:null,pinned:null},client={},S={client,user:{id:OWNER},company:{id:COMPANY},ready:true,loading:false,members:[{user_id:OWNER,company_id:COMPANY,active:true,role:'dealer'}]},session={user:{id:OWNER},session_id:SID,access_token:'header.'+Buffer.from(JSON.stringify({sub:OWNER,session_id:SID})).toString('base64url')+'.signature'},profile={key:'profile-A',client,userId:OWNER,companyId:COMPANY};
 const values=new Map(),returns=ReturnLogin.createOAuthReturn({project:'https://synthetic.supabase.co',storage:{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}});
 const sandbox={snote352OAuthReturn:()=>returns,snote352TakeGoogleNotice:()=>null,S,currentUser:{username:'cld_'+OWNER,role:'dealer'},gate:{hidden:true},snoteIdleVerifiedSessions:new Map([[client,{userId:OWNER,sessionId:session.session_id}]]),snoteNavigationSession:1,ownerAlias:id=>'cld_'+id,
  snoteProfileContext:()=>profile,snoteProfileAssert:p=>{if(p!==profile||profile.userId!==S.user.id||profile.companyId!==S.company.id)throw{code:'SNOTE_PROFILE_CONTEXT'};},
  snoteProfilePinned:async()=>f.pinned?f.pinned():({user:{id:OWNER},session,token:session.access_token,url:'https://synthetic.supabase.co',key:'synthetic-anon'}),snoteIdleSessionId:value=>value.session_id,
  URL,AbortController,TextDecoder,Uint8Array,setTimeout,clearTimeout,window:{location:new URL('https://s-note.kr/'),SnoteIdleSession:{inspect:()=>({armed:true,expired:false,sessionId:SID,deadline:Date.now()+300000})}},fetch:async(url,init)=>{const call={url:String(url),...init,body:JSON.parse(init.body)};f.calls.push(call);return f.reply?f.reply(call):new Response(JSON.stringify({companyId:COMPANY,userId:OWNER,configured:false,connection:null,availableTopics:[]}),{headers:{'Content-Type':'application/json'}});}};
 vm.runInNewContext(section,sandbox);Object.assign(f,{sandbox,S,session,profile,google:sandbox.window.snoteGoogleCalendarBridge,scheduler:sandbox.window.snoteDealerSchedulerBridge});return f;
}
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});

test('Google metadata actions pin the exact S-NOTE JWT/tenant/session and use a same-origin uncached endpoint',async()=>{
 const f=fixture(),context=f.google.context();assert(context);const result=await f.google.status(context);assert.equal(result.companyId,COMPANY);const call=f.calls[0];
 assert.equal(call.url,'https://s-note.kr/api/google-calendar');assert.equal(call.headers.Authorization,'Bearer '+f.session.access_token);assert.equal(call.credentials,'omit');assert.equal(call.cache,'no-store');assert.equal(call.redirect,'error');assert.deepEqual(call.body,{companyId:COMPANY,action:'status',payload:{}});assert(!('apikey'in call.headers));
 f.reply=()=>response({authorizationUrl:AUTH_URL});await f.google.connect(context,{replace:true});assert.equal(f.calls[1].credentials,'same-origin','The HttpOnly browser-bound OAuth cookie must be accepted');assert.deepEqual(f.calls[1].body.payload,{replace:true});
});

test('missing live-session proof, inactive membership and mismatched pinned session never issue Google calls',async()=>{
 const f=fixture();f.sandbox.snoteIdleVerifiedSessions.clear();assert.equal(f.google.context(),null);await assert.rejects(f.google.status({}),e=>e.code==='CONTEXT_CHANGED');assert.equal(f.calls.length,0);
 const g=fixture(),context=g.google.context();g.pinned=async()=>({user:{id:OWNER},session:{...g.session,session_id:'other-session'},token:'must-not-be-used',url:'https://synthetic.supabase.co',key:'synthetic'});await assert.rejects(g.google.status(context),e=>e.code==='CONTEXT_CHANGED');assert.equal(g.calls.length,0);
 const h=fixture(),original=h.google.context();h.S.members[0].active=false;assert.equal(h.google.current(original),false);await assert.rejects(h.google.status(original),e=>e.code==='CONTEXT_CHANGED');assert.equal(h.calls.length,0);
});

test('company/account changes while auth or body reads are pending invalidate late Google metadata',async()=>{
 const f=fixture(),gate=deferred(),began=deferred(),context=f.google.context();f.pinned=async()=>{began.resolve();await gate.promise;return{user:{id:OWNER},session:f.session,token:'old.jwt',url:'https://synthetic.supabase.co',key:'synthetic'};};const pending=f.google.status(context);await began.promise;f.S.company={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'};gate.resolve();await assert.rejects(pending,e=>e.code==='CONTEXT_CHANGED');assert.equal(f.calls.length,0);
 const g=fixture(),read=deferred(),started=deferred(),old=g.google.context();g.reply=()=>({ok:true,status:200,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({async read(){started.resolve();await read.promise;return{done:true};},cancel:async()=>{}})}});const late=g.google.status(old);await started.promise;g.S.user={id:OTHER};read.resolve();await assert.rejects(late,e=>e.code==='CONTEXT_CHANGED');
});

test('Google bridge rejects owner mismatches, HTML, oversized JSON and unauthorized OAuth destinations',async()=>{
 for(const reply of [()=>response({companyId:COMPANY,userId:OTHER}),()=>new Response('<html>Proxy failure</html>',{status:502,headers:{'Content-Type':'text/html'}}),()=>response({companyId:COMPANY,userId:OWNER,padding:'x'.repeat(196608)})]){const f=fixture();f.reply=reply;await assert.rejects(f.google.status(f.google.context()),e=>e.code==='INVALID_RESPONSE');}
 const f=fixture();f.reply=()=>response({authorizationUrl:'https://attacker.invalid/oauth'});await assert.rejects(f.google.connect(f.google.context()),e=>e.code==='INVALID_RESPONSE');
 const g=fixture();g.reply=()=>response({ok:false,code:'GOOGLE_CALENDAR_RECONNECT_REQUIRED'},401);await assert.rejects(g.google.sync(g.google.context(),{}),e=>e.code==='GOOGLE_CALENDAR_RECONNECT_REQUIRED');
});

test('scheduler v3 falls back only for an explicitly missing RPC and retains exact whole-delete/exception contracts',async()=>{
 const f=fixture(),context=f.scheduler.context();assert.equal(f.scheduler.schemaVersion,3);f.reply=call=>call.url.endsWith('/snote_schedule_list_v3')?response({code:'PGRST202',message:'Synthetic missing RPC'},404):response({synthetic:true});assert.equal((await f.scheduler.listMonth(context,'2026-11')).synthetic,true);assert.equal(f.calls.length,2);assert(f.calls[1].url.endsWith('/snote_schedule_list_v2'));
 f.calls=[];f.reply=call=>call.url.endsWith('/snote_schedule_save_v3')?response({code:'PGRST202'},404):response({synthetic:true});await f.scheduler.save(context,{id:OWNER,title:'Legacy payload'},1);assert(f.calls[1].url.endsWith('/snote_schedule_save'));
 f.calls=[];await assert.rejects(f.scheduler.save(context,{id:OWNER,extended:{version:1}},1),e=>e.code==='SCHEDULE_CLIENT_UPDATE_REQUIRED');assert.equal(f.calls.length,1,'A rich schedule must never be flattened through the legacy RPC');
 f.calls=[];f.reply=call=>call.url.endsWith('/snote_schedule_delete_v3')?response({code:'PGRST202'},404):response({synthetic:true});await f.scheduler.remove(context,OWNER,4);assert.equal(f.calls.length,2);assert(f.calls[1].url.endsWith('/snote_schedule_delete'));assert.deepEqual(f.calls[1].body,{p_expected_company_id:COMPANY,p_event_id:OWNER,p_expected_revision:4});
 f.calls=[];f.reply=()=>response({synthetic:true});await f.scheduler.exception(context,OWNER,OWNER+'@2026-11-23',null,4,true);assert(f.calls[0].url.endsWith('/snote_schedule_exception_v3'));assert.deepEqual(f.calls[0].body,{p_expected_company_id:COMPANY,p_event_id:OWNER,p_occurrence_id:OWNER+'@2026-11-23',p_event:null,p_expected_revision:4,p_cancelled:true});await f.scheduler.remove(context,OWNER,4);assert(f.calls[1].url.endsWith('/snote_schedule_delete_v3'));
});

test('scheduler auth, conflict, invalid JSON and generic failures never trigger legacy RPC fallback',async()=>{
 for(const method of ['listMonth','remove'])for(const reply of [()=>response({code:'42501'},403),()=>response({code:'40001'},409),()=>response({code:'42883'},400),()=>new Response('invalid',{status:502}),()=>response({ok:false,code:'OTHER'})]){const f=fixture();f.reply=reply;await assert.rejects(method==='listMonth'?f.scheduler.listMonth(f.scheduler.context(),'2026-11'):f.scheduler.remove(f.scheduler.context(),OWNER,4));assert.equal(f.calls.length,1);}
});

test('calendar revision checks are scoped, uncached read-only RPCs and reject malformed or foreign authority',async()=>{
 const f=fixture(),context=f.scheduler.context();f.reply=()=>response({ok:true,companyId:COMPANY,ownerId:OWNER,revision:'9007199254740993'});
 assert.equal((await f.scheduler.revision(context)).revision,'9007199254740993');assert(f.calls[0].url.endsWith('/snote_schedule_live_status_v1'));assert.deepEqual(f.calls[0].body,{p_expected_company_id:COMPANY});assert.equal(f.calls[0].cache,'no-store');
 for(const change of[{ownerId:OTHER},{companyId:OTHER},{revision:1},{revision:'01'},{revision:'-1'},{revision:'1e3'}]){f.reply=()=>response({ok:true,companyId:COMPANY,ownerId:OWNER,revision:'1',...change});await assert.rejects(f.scheduler.revision(context),e=>e.code==='INVALID_RESPONSE');}
 f.reply=()=>response({code:'PGRST202'},404);const before=f.calls.length;await assert.rejects(f.scheduler.revision(context),e=>e.code==='SETUP_REQUIRED');assert.equal(f.calls.length,before+1,'A missing revision RPC must never fall back to full schedule reads');
});

test('private calendar watch receives only revision invalidations for the exact live owner session',()=>{
 const f=fixture(),context=f.scheduler.context(),received=[],statuses=[],removed=[];let channel;
 let channels=0;f.S.client.channel=(topic,options)=>{channels++;channel={topic,options,handlers:{},on(kind,filter,callback){assert.equal(kind,'broadcast');this.handlers[filter.event]=callback;return this;},subscribe(callback){this.status=callback;return this;}};return channel;};f.S.client.removeChannel=value=>removed.push(value);
 const unwatch=f.scheduler.watch(context,value=>received.push(value),value=>statuses.push(value)),second=[];const stopSecond=f.google.watch(context,()=>{},value=>second.push(value));assert.equal(channels,1);assert.equal(channel.topic,'snote:schedule:'+COMPANY+':'+OWNER);assert.equal(channel.options.config.private,true);assert.deepEqual(Object.keys(channel.handlers),['changed','status']);
 channel.handlers.changed({payload:{revision:'2'}});channel.status('SUBSCRIBED');for(const payload of[{revision:'3',title:'forbidden'},{revision:3},{revision:'02'},null])channel.handlers.changed({payload});channel.handlers.status({payload:{}});channel.handlers.status({payload:{email:'forbidden'}});assert.deepEqual(received,['2']);assert.deepEqual(statuses,['SUBSCRIBED','CHANGED']);assert.deepEqual(second,statuses);
 unwatch();unwatch();assert.equal(removed.length,0,'The shared owner channel stays until its last visible consumer leaves');f.sandbox.snoteIdleVerifiedSessions.set(f.S.client,{userId:OWNER,sessionId:OTHER});channel.handlers.changed({payload:{revision:'4'}});channel.status('SUBSCRIBED');assert.deepEqual(received,['2']);assert.deepEqual(second,['SUBSCRIBED','CHANGED']);stopSecond();assert.equal(removed.length,1);channel.handlers.changed({payload:{revision:'5'}});assert.deepEqual(received,['2']);
});

test('cancelled revision checks pass cancellation into the wire request',async()=>{
 const f=fixture(),context=f.scheduler.context(),controller=new AbortController(),began=deferred();f.reply=call=>new Promise((resolve,reject)=>{began.resolve(call);call.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});});
 const pending=f.scheduler.revision(context,{signal:controller.signal});const call=await began.promise;controller.abort();await assert.rejects(pending);assert.equal(call.signal.aborted,true);
});

function completeReadFixture(f,count=51){
 const Complete=require('../assets/calendar-complete.js'),Store=require('../assets/dealer-scheduler-store.js'),month='2026-12',today='2026-12-13',range=Store.model.monthRange(month);
 const rows=Array.from({length:count},(_,index)=>{const id='00000000-0000-4000-8000-'+(index+1).toString(16).padStart(12,'0');return{id,title:'합성 일정',notes:'',eventDate:today,endDate:today,time:null,recurrence:'none',completed:false,revision:1,seriesId:id,occurrenceId:id+'@'+today,occurrenceStartDate:today,occurrenceEndDate:today,extended:Store.model.defaultExtended()};});
 const meta={companyId:COMPANY,ownerId:OWNER,actorRole:'dealer',month,today,...range,counts:{calendar:count,today:count,upcoming:0,overdue:0},dayCounts:Object.fromEntries(Store.model.calendarGrid(month).filter(Boolean).map(day=>[day,day===today?count:0])),instanceState:{pending:false,...range}};
 const collections={calendar:rows,today:rows,upcoming:[],overdue:[],businessOverlays:[]};
 f.sandbox.window.SnoteCalendarComplete=Complete;f.sandbox.window.SnoteDealerSchedulerData=Store;
 const reply=call=>{
  if(call.url.endsWith('/snote_schedule_list_v3'))return response({...meta,schemaVersion:3,liveRevision:'1',truncated:{calendar:count>500,today:count>50,upcoming:false,overdue:false},events:rows.slice(0,500),todayEvents:rows.slice(0,50),upcomingEvents:[],overdueEvents:[],businessOverlays:[]});
  if(call.url.endsWith('/snote_schedule_live_status_v1'))return response({ok:true,companyId:COMPANY,ownerId:OWNER,revision:'1'});
  assert(call.url.endsWith('/snote_schedule_section_v1'));const {p_section:section,p_offset:offset,p_expected_live_revision:revision}=call.body;assert(revision===null||revision==='1');const all=collections[section],items=all.slice(offset,offset+256),next=offset+items.length;
  return response({...meta,schemaVersion:1,ok:true,liveRevision:'1',section,total:all.length,offset,items,nextOffset:next<all.length?next:null,hasMore:next<all.length});
 };return {reply,month};
}

test('actual cloud month bridge completes truncated sections with the pinned JWT then verifies the revision',async()=>{
 const f=fixture(),{reply,month}=completeReadFixture(f);f.reply=reply;const value=await f.scheduler.listMonth(f.scheduler.context(),month);assert.equal(value.schemaVersion,4);assert.equal(value.events.length,51);assert.equal(value.todayEvents.length,51);assert.equal(f.calls.length,3);
 assert(f.calls[1].url.endsWith('/snote_schedule_section_v1'));assert.deepEqual(f.calls[1].body,{p_expected_company_id:COMPANY,p_month:month,p_section:'today',p_offset:0,p_expected_live_revision:'1'});
 for(const call of f.calls){assert.equal(call.headers.Authorization,'Bearer '+f.session.access_token);assert.equal(call.credentials,'omit');assert.equal(call.cache,'no-store');}
});

test('actual cloud response-size guard bootstraps bounded complete section reads without returning partial data',async()=>{
 const f=fixture(),{reply,month}=completeReadFixture(f);f.reply=call=>call.url.endsWith('/snote_schedule_list_v3')?response({padding:'x'.repeat(8388608)}):reply(call);const value=await f.scheduler.listMonth(f.scheduler.context(),month);assert.equal(value.schemaVersion,4);assert.equal(value.todayEvents.length,51);assert.equal(f.calls.length,7);assert(f.calls.slice(1,6).every(call=>call.url.endsWith('/snote_schedule_section_v1')));
});

test('actual cloud base deadline has an explicit one-time section fallback, while authority denial never does',async()=>{
 const f=fixture(),{reply,month}=completeReadFixture(f),nativeSetTimeout=setTimeout;f.sandbox.setTimeout=(callback,ms)=>nativeSetTimeout(callback,ms===15000?20:ms);
 f.reply=call=>call.url.endsWith('/snote_schedule_list_v3')?new Promise((resolve,reject)=>call.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true})):reply(call);
 assert.equal((await f.scheduler.listMonth(f.scheduler.context(),month)).todayEvents.length,51);assert.equal(f.calls.filter(call=>call.url.endsWith('/snote_schedule_list_v3')).length,1);
 const g=fixture();completeReadFixture(g);g.reply=()=>response({code:'42501'},403);await assert.rejects(g.scheduler.listMonth(g.scheduler.context(),month),error=>error.code==='FORBIDDEN');assert.equal(g.calls.length,1);
});

test('cloud paging cancellation retires held responses without another page or revision request',async()=>{
 const f=fixture(),{reply,month}=completeReadFixture(f),controller=new AbortController(),began=deferred();f.reply=call=>call.url.endsWith('/snote_schedule_section_v1')?new Promise((resolve,reject)=>{began.resolve(call);call.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});}):reply(call);
 const pending=f.scheduler.listMonth(f.scheduler.context(),month,{signal:controller.signal}),call=await began.promise;controller.abort();await assert.rejects(pending,error=>error.code==='SCHEDULE_STALE');assert.equal(call.signal.aborted,true);assert.equal(f.calls.length,2);
});

test('a late authority denial outranks an already expired calendar transport timer',async()=>{
 const f=fixture(),{reply,month}=completeReadFixture(f),nativeSetTimeout=setTimeout;f.sandbox.setTimeout=(callback,ms)=>nativeSetTimeout(callback,ms===15000?10:ms);
 // Deliberately ignore AbortSignal to exercise a non-cooperating intermediary.
 f.reply=call=>call.url.endsWith('/snote_schedule_list_v3')?new Promise(resolve=>nativeSetTimeout(()=>resolve(response({code:'42501'},403)),20)):reply(call);
 await assert.rejects(f.scheduler.listMonth(f.scheduler.context(),month),error=>error.code==='FORBIDDEN');assert.equal(f.calls.length,1);
});

test('cancellation while session proof is pending never starts a calendar wire request',async()=>{
 const f=fixture(),{month}=completeReadFixture(f),held=deferred(),began=deferred(),controller=new AbortController();f.pinned=async()=>{began.resolve();await held.promise;return{user:{id:OWNER},session:f.session,token:f.session.access_token,url:'https://synthetic.supabase.co',key:'synthetic'};};
 const pending=f.scheduler.listMonth(f.scheduler.context(),month,{signal:controller.signal});await began.promise;controller.abort();held.resolve();await assert.rejects(pending,error=>error.code==='SCHEDULE_STALE');assert.equal(f.calls.length,0);
});
