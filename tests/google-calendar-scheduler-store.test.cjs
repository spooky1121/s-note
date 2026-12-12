'use strict';
// Pure synthetic RPC fixtures: no Google credentials, network, operating data, or persistent storage.
const assert=require('node:assert/strict'),test=require('node:test');
const API=require('../assets/dealer-scheduler-store.js'),M=API.model;
const OWNER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STAMP='2026-11-23T03:00:00.000Z',clone=value=>JSON.parse(JSON.stringify(value));
const stored=(patch={})=>({id:crypto.randomUUID(),title:'합성 일정',notes:'',eventDate:'2026-11-23',endDate:'2026-11-23',recurrence:'none',time:'09:30',completed:false,revision:1,createdAt:STAMP,updatedAt:STAMP,extended:M.defaultExtended(),...patch});
function fixture(t){
 const f={context:{key:'scope-A',companyId:COMPANY,actorId:OWNER,role:'dealer',ready:true},rows:new Map(),instances:new Map(),exceptions:new Map(),acks:new Map(),saves:[],exceptionCalls:[],onRead:null,onSave:null,onException:null};
 f.add=row=>{f.rows.set(row.id,clone(row));return row;};
 f.envelope=(ctx,month)=>{
  const range=M.monthRange(month),today=M.businessDate(STAMP),base=[...f.rows.values()].flatMap(row=>M.occurrences(row,range.rangeStart,range.rangeEnd)),all=base.filter(row=>!f.exceptions.has(row.occurrenceId));
  for(const row of [...f.exceptions.values(),...[...f.instances.values()].flat()])if(row&&row.occurrenceStartDate<=range.rangeEnd&&row.occurrenceEndDate>=range.rangeStart)all.push(clone(row));
  const groups={calendar:all,today:all.filter(x=>x.occurrenceStartDate<=today&&x.occurrenceEndDate>=today),upcoming:all.filter(x=>!x.completed&&x.occurrenceStartDate>today),overdue:all.filter(x=>!x.completed&&x.occurrenceEndDate<today)};
  const counts=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])),truncated=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length>(k==='calendar'?500:50)]));
  return {schemaVersion:3,companyId:ctx.companyId,ownerId:ctx.actorId,month,today,...range,events:all,todayEvents:groups.today,upcomingEvents:groups.upcoming,overdueEvents:groups.overdue,counts,truncated,dayCounts:Object.fromEntries(M.calendarGrid(month).filter(Boolean).map(day=>[day,all.filter(e=>e.occurrenceStartDate<=day&&e.occurrenceEndDate>=day).length])),instanceState:{pending:false,...range}};
 };
 f.commitSave=(ctx,wire,expected)=>{
  assert(!Object.hasOwn(wire.extended,'source'));for(const key of ['googleEventId','googleOriginal','originalStart','readOnly','masterTime'])assert(!Object.hasOwn(wire.extended,key));
  const old=f.rows.get(wire.id);if(old?old.revision!==expected:expected!==0)throw{code:'SCHEDULE_CONFLICT'};
  const row={...clone(wire),extended:{...M.defaultExtended(),...old?.extended,...wire.extended},revision:expected+1,createdAt:old?.createdAt||STAMP,updatedAt:STAMP};f.rows.set(row.id,row);
  return {ok:true,companyId:ctx.companyId,ownerId:ctx.actorId,event:clone(row),duplicate:false};
 };
 f.commitException=(ctx,id,occurrenceId,wire,expected,cancelled)=>{
  const hash=JSON.stringify([id,occurrenceId,wire,expected,cancelled]);if(f.acks.has(hash))return clone(f.acks.get(hash));
  const old=f.rows.get(id);if(!old||old.revision!==expected)throw{code:'SCHEDULE_CONFLICT'};
  const master={...old,revision:expected+1},original=occurrenceId.startsWith('google:')?f.instances.get(id).find(row=>row.occurrenceId===occurrenceId):null;
  const ext={...old.extended,...wire?.extended,masterStartDate:old.eventDate,masterEndDate:old.endDate,masterTime:old.time,masterEndTime:old.extended.endTime,...(original?original.extended:{exception:true,originalStart:occurrenceId.slice(37)})};
  const occurrence=cancelled?null:{...master,title:wire.title,notes:wire.notes,time:wire.time,completed:wire.completed,extended:ext,seriesId:id,occurrenceId,occurrenceStartDate:wire.eventDate,occurrenceEndDate:wire.endDate};
  f.rows.set(id,master);
  if(original)f.instances.set(id,f.instances.get(id).map(row=>row.occurrenceId===occurrenceId?occurrence:({...row,revision:expected+1})).filter(Boolean));
  else f.exceptions.set(occurrenceId,occurrence);
  const ack={ok:true,companyId:ctx.companyId,ownerId:ctx.actorId,event:clone(master),occurrenceId,cancelled,occurrence:clone(occurrence)};f.acks.set(hash,ack);return clone(ack);
 };
 f.bridge={schemaVersion:3,context:()=>f.context,current:ctx=>ctx.key===f.context.key&&ctx.actorId===f.context.actorId&&ctx.companyId===f.context.companyId,
  listMonth:async(ctx,month)=>f.onRead?f.onRead(ctx,month):f.envelope(ctx,month),
  save:async(ctx,wire,expected)=>{f.saves.push(clone(wire));return f.onSave?f.onSave(ctx,wire,expected):f.commitSave(ctx,wire,expected);},
  exception:async(...args)=>{f.exceptionCalls.push(clone(args));return f.onException?f.onException(...args):f.commitException(...args);}};
 f.store=API.create({bridge:f.bridge,now:()=>Date.parse(STAMP),timeoutMs:1000});t.after(()=>f.store.destroy());return f;
}
function googleInstance(master,id,date,patch={}){return {...master,title:'Google 개별 '+id,time:'18:30',extended:{...master.extended,googleEventId:id,googleRecurringEventId:'googlemaster',originalStart:date+'T09:30:00+09:00',...patch.extended},seriesId:master.id,occurrenceId:'google:'+id,occurrenceStartDate:date,occurrenceEndDate:date,...patch};}

test('v3 rich round trip preserves raw recurrence, long originals, actual duration, timezone and Google reminder objects',()=>{
 const title='긴 일정'.repeat(100),notes='원문 메모\n'.repeat(500),ext={...M.defaultExtended(),source:'google',endTime:'11:15',timeZone:'America/New_York',location:'합성 장소',color:'4',title,notes,recurrenceRules:['RRULE:FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20271123T150000Z','EXDATE;TZID=America/New_York:20261224T093000'],externalRecurrence:true,reminders:{useDefault:false,overrides:[{method:'email',minutes:120},{method:'popup',minutes:15}]},googleOriginal:{id:'googlemaster',summary:title,description:notes,start:{dateTime:'2026-11-23T09:30:00-05:00',timeZone:'America/New_York'},end:{dateTime:'2026-11-23T11:15:00-05:00'},recurrence:['RRULE:FREQ=WEEKLY;BYDAY=MO,TH'],attendees:[{email:'must-not-enter-view.invalid'}]}};
 const row=stored({eventDate:'2026-01-01',endDate:'2026-01-02',extended:ext}),result=M.event(row,{stored:true,rich:true});
 assert.equal(result.endDate,'2026-01-02');assert.equal(result.extended.title,title);assert.equal(result.extended.notes,notes);assert.deepEqual(result.extended.recurrenceRules,ext.recurrenceRules);assert.deepEqual(result.extended.reminders,ext.reminders);assert(!Object.hasOwn(result.extended.googleOriginal,'attendees'));assert.deepEqual(M.occurrences(row,'2026-11-01','2026-12-05'),[],'Never invent local instances of an arbitrary Google RRULE');
 assert.deepEqual(M.extended({...M.defaultExtended(),reminders:[{method:'popup',minutes:0}]}).reminders,{useDefault:false,overrides:[{method:'popup',minutes:0}]});
 for(const patch of [{timeZone:'not/a/zone'},{color:'#ffffff'},{location:'가'.repeat(2049)},{recurrenceRules:Array(101).fill('RRULE:FREQ=DAILY')},{reminders:{useDefault:false,overrides:[{method:'popup',minutes:40321}]}}])assert.throws(()=>M.extended({...M.defaultExtended(),...patch}));
});

test('v3 validates authoritative Google instances independently of native recurrence and preserves per-instance overrides',async t=>{
 const f=fixture(t),master=f.add(stored({eventDate:'2026-01-01',endDate:'2026-01-01',extended:{...M.defaultExtended(),source:'google',externalRecurrence:true,recurrenceRules:['RRULE:FREQ=MONTHLY;BYDAY=2MO'],googleEventId:'googlemaster'}}));
 f.instances.set(master.id,[googleInstance(master,'one_20261123T093000Z','2026-11-23'),googleInstance(master,'two_20261127T093000Z','2026-11-27',{title:'다른 개별 제목',time:'21:00'})]);
 assert((await f.store.refresh({month:'2026-11'})).ok);const snapshot=f.store.snapshot();assert.equal(snapshot.schemaVersion,3);assert.equal(snapshot.items.length,2);assert.equal(snapshot.items[1].time,'21:00');assert.equal(snapshot.items[1].title,'다른 개별 제목');assert.deepEqual(snapshot.instanceState,{pending:false,...M.monthRange('2026-11')});assert(Object.isFrozen(snapshot.items[0].extended.recurrenceRules));
});

test('v3 instance support requires bridge capability, exact Google instance identity and validated pending coverage',async t=>{
 for(const corrupt of [r=>{r.events[0].extended.googleEventId='different';},r=>{r.events[0].seriesId=OTHER;},r=>{r.events[0].occurrenceEndDate='2026-11-22';},r=>{r.instanceState.rangeEnd='2026-12-31';},r=>{delete r.events[0].extended;}]){
  const f=fixture(t),master=f.add(stored({extended:{...M.defaultExtended(),source:'google',externalRecurrence:true,googleEventId:'googlemaster'}}));f.instances.set(master.id,[googleInstance(master,'instanceone','2026-11-23')]);f.onRead=(ctx,m)=>{const raw=f.envelope(ctx,m);corrupt(raw);return raw;};assert.equal((await f.store.refresh({month:'2026-11'})).error.code,'SCHEDULE_ACK_INVALID');assert.deepEqual(f.store.snapshot().items,[]);
 }
 const old=fixture(t);old.bridge.schemaVersion=2;assert.equal((await old.store.refresh({month:'2026-11'})).error.code,'SCHEDULE_ACK_INVALID');
 const pending=fixture(t);pending.onRead=(ctx,m)=>({...pending.envelope(ctx,m),instanceState:{pending:true,...M.monthRange(m)}});assert((await pending.store.refresh({month:'2026-11'})).ok);assert.equal(pending.store.snapshot().instanceState.pending,true);
});

test('v3 normal save sends mutable rich fields only, preserves provider metadata server-side and acknowledges exact semantics',async t=>{
 const f=fixture(t),row=f.add(stored({extended:{...M.defaultExtended(),source:'google',googleEventId:'googleoriginal',googleOriginal:{id:'googleoriginal',summary:'합성 일정'},readOnly:false}}));assert((await f.store.refresh({month:'2026-11'})).ok);
 const saved=await f.store.upsert({...f.store.snapshot().items[0],title:'수정 일정',extended:{...row.extended,location:'새 장소',endTime:'11:00',color:'3',reminders:{useDefault:false,overrides:[{method:'popup',minutes:30}]}}},{scope:'series'});
 assert(saved.ok);assert.equal(f.saves.length,1);assert.equal(saved.event.extended.googleEventId,'googleoriginal');assert.equal(saved.event.extended.location,'새 장소');assert.equal(saved.event.extended.endTime,'11:00');assert.equal(f.saves[0].extended.source,undefined);
 const fresh={...API.newEvent({eventDate:'2026-11-23'}),title:'새 기본 일정'};assert((await f.store.upsert(fresh)).ok,'Rich bridge fills only the explicit new-event defaults');
});

test('v3 native this-occurrence edits keep the master anchor, move actual dates and cancel only that occurrence',async t=>{
 const f=fixture(t),master=f.add(stored({eventDate:'2026-10-31',endDate:'2026-11-01',recurrence:'monthly'}));await f.store.refresh({month:'2026-11'});const occurrence=f.store.snapshot().items.find(row=>row.occurrenceStartDate==='2026-11-30');
 const changed=await f.store.upsert({...occurrence,title:'이 일정만 이동',eventDate:'2026-11-28',endDate:'2026-11-29',time:'14:00'},{scope:'occurrence'});
 assert(changed.ok);assert.equal(f.saves.length,0);assert.equal(f.exceptionCalls.length,1);assert.equal(changed.event.occurrenceId,occurrence.occurrenceId);assert.equal(changed.event.occurrenceStartDate,'2026-11-28');assert.equal(changed.masterEvent.eventDate,'2026-10-31');assert.equal(changed.masterEvent.endDate,'2026-11-01');assert.equal(changed.masterEvent.recurrence,'monthly');assert.equal(changed.masterEvent.title,'합성 일정');assert.equal(f.store.snapshot().items.find(row=>row.occurrenceId===occurrence.occurrenceId).extended.exception,true);
 const cancelled=await f.store.remove(changed.event,{scope:'occurrence'});assert(cancelled.ok);assert.equal(cancelled.occurrenceId,occurrence.occurrenceId);assert.equal(f.rows.size,1);assert(f.store.snapshot().items.some(row=>row.occurrenceId!==occurrence.occurrenceId));
});

test('v3 Google instances default to exception edits and explicit series scope uses the whole-series save',async t=>{
 const f=fixture(t),master=f.add(stored({eventDate:'2026-01-01',endDate:'2026-01-01',extended:{...M.defaultExtended(),source:'google',externalRecurrence:true,recurrenceRules:['RRULE:FREQ=WEEKLY;BYDAY=MO'],googleEventId:'googlemaster'}}));f.instances.set(master.id,[googleInstance(master,'googleinstance','2026-11-23')]);await f.store.refresh({month:'2026-11'});
 const occurrence=f.store.snapshot().items[0],saved=await f.store.upsert({...occurrence,title:'Google 개별 수정',eventDate:'2026-11-24',endDate:'2026-11-24'});assert(saved.ok);assert.equal(f.exceptionCalls.length,1);assert.equal(f.saves.length,0);assert.equal(saved.event.occurrenceStartDate,'2026-11-24');
 const entire=await f.store.upsert({...master,revision:2,title:'Google 시리즈 수정'},{scope:'series'});assert(entire.ok);assert.equal(f.saves.length,1);assert.equal(entire.event.eventDate,'2026-01-01');assert.deepEqual(entire.event.extended.recurrenceRules,master.extended.recurrenceRules);
});

test('v3 lost exception edit ACK reconciles by occurrence identity, actual dates, rich payload and next master revision',async t=>{
 const f=fixture(t),master=f.add(stored({eventDate:'2026-10-23',endDate:'2026-10-23',recurrence:'monthly'}));await f.store.refresh({month:'2026-11'});const occurrence=f.store.snapshot().items[0];
 f.onException=(...args)=>{f.commitException(...args);throw {code:'NETWORK'};};
 const result=await f.store.upsert({...occurrence,title:'응답 없는 개별 변경',eventDate:'2026-11-24',endDate:'2026-11-24',extended:{...occurrence.extended,location:'개별 장소'}},{scope:'occurrence'});
 assert(result.ok);assert.equal(result.event.occurrenceId,occurrence.occurrenceId);assert.equal(result.event.revision,2);assert.equal(f.exceptionCalls.length,1);assert.equal(f.rows.get(master.id).revision,2);assert.equal(f.store.snapshot().uncertain,false);
});

test('v3 lost occurrence cancellation ACK stays uncertain until the same idempotent CAS replay confirms it',async t=>{
 const f=fixture(t);f.add(stored({recurrence:'daily'}));await f.store.refresh({month:'2026-11'});const occurrence=f.store.snapshot().items[0];f.onException=(...args)=>{f.commitException(...args);throw{code:'NETWORK'};};
 const first=await f.store.remove(occurrence,{scope:'occurrence'});assert.equal(first.ok,false);assert.equal(first.uncertain,true);assert.equal(f.store.snapshot().items.some(row=>row.occurrenceId===occurrence.occurrenceId),false);assert.equal((await f.store.remove({...occurrence,revision:2},{scope:'occurrence'})).ok,false);
 f.onException=null;const replay=await f.store.remove(occurrence,{scope:'occurrence'});assert(replay.ok);assert.equal(replay.revision,2);assert.equal(f.exceptionCalls.length,2);assert.equal(f.rows.size,1);
});

test('v3 rich changes are part of uncertain save fingerprints and must not be silently dropped on legacy bridges',async t=>{
 const f=fixture(t),row=f.add(stored());await f.store.refresh({month:'2026-11'});f.onSave=()=>{throw {code:'NETWORK'};};f.onRead=()=>{throw{code:'NETWORK'};};const desired={...row,extended:{...row.extended,location:'지켜야 하는 편집'}};
 assert.equal((await f.store.upsert(desired)).uncertain,true);assert.equal((await f.store.upsert({...desired,extended:{...desired.extended,location:'다른 장소'}})).error.code,'SCHEDULE_UNCERTAIN_EDIT');assert.equal(f.saves.length,1);
 const old=fixture(t);old.bridge.schemaVersion=2;assert.equal((await old.store.upsert(desired)).error.code,'SCHEDULE_CLIENT_UPDATE_REQUIRED');assert.equal(old.saves.length,0);
});

test('v3 readonly business projections reject mutation and cannot be made writable by changing a caller copy',async t=>{
 const f=fixture(t);f.add(stored({extended:{...M.defaultExtended(),source:'business',calendarOnly:true,readOnly:true}}));await f.store.refresh({month:'2026-11'});const row=f.store.snapshot().items[0];
 assert.equal((await f.store.upsert({...row,extended:{...row.extended,readOnly:false}})).error.code,'SCHEDULE_EVENT_UNAVAILABLE');assert.equal((await f.store.remove(row)).error.code,'SCHEDULE_EVENT_UNAVAILABLE');assert.equal(f.saves.length,0);assert.equal(f.exceptionCalls.length,0);
});

test('v3 business calendar overlays stay separate from source data and accept the original non-UUID business IDs',async t=>{
 const f=fixture(t),business=stored({id:'car-legacy-47',title:'[출고] 합성 차량',extended:{...M.defaultExtended(),source:'business',calendarOnly:true,readOnly:false}}),sourceKey='car_sale:car-legacy-47';
 f.onRead=(ctx,month)=>({...f.envelope(ctx,month),businessOverlays:[{sourceKey,event:business,deleted:false,revision:3},{sourceKey:'car_purchase:other-car',event:null,deleted:true,revision:2}]});
 assert((await f.store.refresh({month:'2026-11'})).ok);const snapshot=f.store.snapshot();assert.equal(snapshot.items.length,0);assert.equal(snapshot.businessOverlays.length,2);assert.equal(snapshot.businessOverlays[0].event.id,'car-legacy-47');assert.equal(snapshot.businessOverlays[0].event.revision,3);assert.equal(snapshot.businessOverlays[1].event,null);assert.equal(f.rows.size,0);assert(Object.isFrozen(snapshot.businessOverlays[0].event.extended));
 for(const corrupt of [rows=>{rows[0].sourceKey='unknown:car';},rows=>{rows[0].event.extended.source='google';},rows=>{rows[1].sourceKey=sourceKey;},rows=>{rows[0].event.eventDate='2026-02-30';}]){
  f.onRead=(ctx,m)=>{const overlays=[{sourceKey,event:clone(business),deleted:false,revision:1},{sourceKey:'car_contract:other',event:null,deleted:true,revision:2}];corrupt(overlays);return{...f.envelope(ctx,m),businessOverlays:overlays};};assert.equal((await f.store.refresh({month:'2026-11',force:true})).error.code,'SCHEDULE_ACK_INVALID');
 }
});

test('v3 explicit timestamp clearing tolerates canonical omission while timezone metadata survives the write',async t=>{
 const f=fixture(t),row=f.add(stored({extended:{...M.defaultExtended(),startDateTime:'2026-11-23T00:30:00.000Z',endDateTime:'2026-11-23T01:00:00.000Z',displayTimeZone:'Asia/Seoul',sourceTimeZone:'UTC'}}));await f.store.refresh({month:'2026-11'});
 f.onSave=(ctx,wire,expected)=>{const result=f.commitSave(ctx,wire,expected);delete result.event.extended.startDateTime;delete result.event.extended.endDateTime;return result;};
 const result=await f.store.upsert({...row,extended:{...row.extended,startDateTime:null,endDateTime:null}});assert(result.ok);assert.equal(result.event.extended.displayTimeZone,'Asia/Seoul');assert.equal(result.event.extended.sourceTimeZone,'UTC');assert.equal(f.saves[0].extended.startDateTime,null);
});

test('v3 whole-series originals survive a one-level immutable master-details projection without entering a write',async t=>{
 const f=fixture(t),details={...M.defaultExtended(),source:'google',title:'원본 시리즈',notes:'원본 상세',location:'원본 장소',googleEventId:'googlemaster'},row=f.add(stored({extended:{...details,masterTitle:'원본 시리즈',masterNotes:'원본 상세',masterDetails:details,masterStartDate:'2026-11-23',masterEndDate:'2026-11-23',masterTime:'09:30',masterEndTime:null}}));
 assert((await f.store.refresh({month:'2026-11'})).ok);const view=f.store.snapshot().items[0];assert.equal(view.extended.masterDetails.location,'원본 장소');assert(Object.isFrozen(view.extended.masterDetails));
 const result=await f.store.upsert({...view,title:'원본 시리즈',notes:'원본 상세'},{scope:'series'});assert(result.ok);for(const key of ['masterTitle','masterNotes','masterDetails','masterStartDate','masterEndDate','masterTime','masterEndTime'])assert(!Object.hasOwn(f.saves[0].extended,key));
 assert.throws(()=>M.extended({...details,masterDetails:{...details,masterDetails:details}}));assert.throws(()=>M.extended({...details,masterDetails:{...details,masterTitle:'재귀'}}));
});

test('a v3-capable bridge with an explicit legacy-list fallback keeps the old eight-field save and rejects rich edits',async t=>{
 const f=fixture(t),row=f.add(stored());f.onRead=(ctx,month)=>{const raw=clone(f.envelope(ctx,month));raw.schemaVersion=2;delete raw.instanceState;for(const key of ['events','todayEvents','upcomingEvents','overdueEvents'])for(const value of raw[key])delete value.extended;return raw;};
 await f.store.refresh({month:'2026-11'});assert.equal(f.store.snapshot().schemaVersion,2);
 f.onSave=(ctx,wire,expected)=>{assert.deepEqual(Object.keys(wire).sort(),['completed','endDate','eventDate','id','notes','recurrence','time','title']);const saved={...wire,revision:expected+1,createdAt:STAMP,updatedAt:STAMP};f.rows.set(saved.id,{...saved,extended:M.defaultExtended()});return{ok:true,companyId:ctx.companyId,ownerId:ctx.actorId,event:saved,duplicate:false};};
 assert((await f.store.upsert({...f.store.snapshot().items[0],title:'기존 일정 수정'})).ok);assert.equal(f.saves.length,1);assert.equal((await f.store.upsert({...row,extended:row.extended})).error.code,'SCHEDULE_CLIENT_UPDATE_REQUIRED');assert.equal(f.saves.length,1);
});
