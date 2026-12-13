/* Personal scheduler state. Private events stay in memory and enter the view only after server verification. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.SnoteDealerSchedulerData)root.SnoteDealerSchedulerData=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,MAX_REVISION=2147483647,MAX_EVENTS=500,SIDE_LIMIT=50,CACHE_MS=30000,TIMEOUT=15000;
 const keys=['calendar','today','upcoming','overdue'];
 const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const liveToken=value=>typeof value==='string'&&/^(?:0|[1-9]\d{0,18})$/.test(value);
 const newer=(value,previous)=>previous===null||value.length>previous.length||value.length===previous.length&&value>previous;
 const failure=(code,extra={})=>Object.assign(Error(code),{code,...extra});
 const fail=code=>{throw failure(code);};
 const copy=value=>JSON.parse(JSON.stringify(value));
 const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
 const pad=value=>String(value).padStart(2,'0');
 function isMonth(value){return typeof value==='string'&&/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value);}
 function isDate(value){
  if(typeof value!=='string'||!/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number),last=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];return d<=last;
 }
 function utc(value){const [y,m,d]=value.split('-').map(Number),date=new Date(0);date.setUTCFullYear(y,m-1,d);date.setUTCHours(0,0,0,0);return date;}
 const dateKey=date=>{const y=date.getUTCFullYear();return y>=1&&y<=9999?String(y).padStart(4,'0')+'-'+pad(date.getUTCMonth()+1)+'-'+pad(date.getUTCDate()):null;};
 function businessDate(value=new Date()){
  const now=value instanceof Date?value:new Date(value);if(!Number.isFinite(now.getTime()))fail('SCHEDULE_INVALID_DATE');
  const shifted=new Date(now.getTime()+9*3600000),result=dateKey(shifted);if(!result)fail('SCHEDULE_INVALID_DATE');return result;
 }
 function shiftMonth(month,delta){
  if(!isMonth(month)||!Number.isSafeInteger(delta))return null;
  const [y,m]=month.split('-').map(Number),index=(y-1)*12+m-1+delta;
  if(!Number.isSafeInteger(index)||index<0||index>=9999*12)return null;return String(Math.floor(index/12)+1).padStart(4,'0')+'-'+pad(index%12+1);
 }
 function calendarGrid(month){
  if(!isMonth(month))fail('SCHEDULE_INVALID_MONTH');const first=utc(month+'-01'),start=first.getTime()-first.getUTCDay()*86400000;
  const count=Math.max(35,Math.ceil((first.getUTCDay()+monthDays(first.getUTCFullYear(),first.getUTCMonth()+1))/7)*7);
  return Array.from({length:count},(_,i)=>dateKey(new Date(start+i*86400000)));
 }
 function monthRange(month){const dates=calendarGrid(month).filter(Boolean);return {rangeStart:dates[0],rangeEnd:dates.at(-1)};}
 function text(value,max,{required=false,multiline=false}={}){
  if(typeof value!=='string')fail('SCHEDULE_INVALID_EVENT');if(required)value=value.trim();
  const chars=Array.from(value);if(chars.length>max||required&&!chars.length||chars.some(char=>{const n=char.codePointAt(0);return n>=0xd800&&n<=0xdfff;})||
   (multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))fail('SCHEDULE_INVALID_EVENT');return value;
 }
 function revision(value,{draft=false}={}){if(!Number.isInteger(value)||value<(draft?0:1)||value>MAX_REVISION)fail('SCHEDULE_INVALID_REVISION');return value;}
 const RECURRENCES=Object.freeze(['none','daily','weekly','monthly','yearly']),DAY_MS=86400000;
 const dayNumber=value=>Math.floor(utc(value).getTime()/DAY_MS),daysBetween=(a,b)=>dayNumber(b)-dayNumber(a);
 function addDays(value,amount){return dateKey(new Date(utc(value).getTime()+amount*DAY_MS));}
 function monthDays(year,month){return [31,year%4===0&&(year%100!==0||year%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][month-1];}
 function repeatDate(start,kind,index){
  if(!Number.isSafeInteger(index)||index<0)return null;
  if(kind==='none')return index===0?start:null;
  if(kind==='daily'||kind==='weekly')return addDays(start,index*(kind==='weekly'?7:1));
  const [year,month,day]=start.split('-').map(Number);
  const total=kind==='monthly'?(year-1)*12+month-1+index:(year-1+index)*12+month-1;
  if(total<0||total>=9999*12)return null;const y=Math.floor(total/12)+1,m=total%12+1;
  return String(y).padStart(4,'0')+'-'+pad(m)+'-'+pad(Math.min(day,monthDays(y,m)));
 }
 function validOccurrence(series,start,end){
  if(!isDate(start)||!isDate(end)||end<start||daysBetween(start,end)!==daysBetween(series.eventDate,series.endDate)||start<series.eventDate)return false;
  const [sy,sm]=series.eventDate.split('-').map(Number),[y,m]=start.split('-').map(Number);
  const n=series.recurrence==='none'?0:series.recurrence==='daily'?daysBetween(series.eventDate,start):series.recurrence==='weekly'?daysBetween(series.eventDate,start)/7:series.recurrence==='monthly'?(y-sy)*12+m-sm:y-sy;
  return repeatDate(series.eventDate,series.recurrence,n)===start;
 }
 function projectSeries(series,rangeStart,rangeEnd){
  if(!isDate(rangeStart)||!isDate(rangeEnd)||rangeEnd<rangeStart)fail('SCHEDULE_INVALID_EVENT');
  const duration=daysBetween(series.eventDate,series.endDate),earliest=addDays(rangeStart,-duration)||'0001-01-01';let first=0,last=0;
  if(series.recurrence==='daily'||series.recurrence==='weekly'){
   const step=series.recurrence==='weekly'?7:1;first=Math.max(0,Math.ceil(daysBetween(series.eventDate,earliest)/step));last=Math.floor(daysBetween(series.eventDate,rangeEnd)/step);
  }else if(series.recurrence==='monthly'||series.recurrence==='yearly'){
   const parts=value=>value.split('-').map(Number),[by,bm]=parts(series.eventDate),[ay,am]=parts(earliest),[zy,zm]=parts(rangeEnd);
   first=Math.max(0,series.recurrence==='monthly'?(ay-by)*12+am-bm:ay-by);last=series.recurrence==='monthly'?(zy-by)*12+zm-bm:zy-by;
  }
  const out=[];
  for(let n=first;n<=last;n++){
   const start=repeatDate(series.eventDate,series.recurrence,n),end=start&&addDays(start,duration);if(!start||!end||end<rangeStart||start>rangeEnd)continue;
   out.push({...series,seriesId:series.id,occurrenceId:series.id+'@'+start,occurrenceStartDate:start,occurrenceEndDate:end});
  }
  return out;
 }
 function occurrences(records,rangeStart,rangeEnd){
  if(!isDate(rangeStart)||!isDate(rangeEnd)||rangeEnd<rangeStart)fail('SCHEDULE_INVALID_EVENT');
  const rows=Array.isArray(records)?records:[records],seen=new Set(),out=[];
  for(const raw of rows){
   const series=event(raw,{stored:typeof raw?.createdAt==='string'&&typeof raw?.updatedAt==='string',projection:true,rich:object(raw?.extended)});
   const list=series.occurrenceId?[series]:series.extended?.externalRecurrence?[]:projectSeries(series,rangeStart,rangeEnd);
   for(const item of list){if(item.occurrenceEndDate<rangeStart||item.occurrenceStartDate>rangeEnd||seen.has(item.occurrenceId))continue;seen.add(item.occurrenceId);out.push(item);}
  }
  out.sort((a,b)=>a.occurrenceStartDate.localeCompare(b.occurrenceStartDate)||String(a.time||'99:99').localeCompare(String(b.time||'99:99'))||a.id.localeCompare(b.id));return freeze(out);
 }
 const isTime=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
 const googleOccurrence=value=>typeof value==='string'&&/^google:[a-zA-Z0-9_-]{1,1024}$/.test(value);
 const zones=new Set(['Asia/Seoul','UTC']);
 function zoneName(value){const zone=text(value,100,{required:true});if(!zones.has(zone)){try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{fail('SCHEDULE_INVALID_EVENT');}if(zones.size<64)zones.add(zone);}return zone;}
 const defaultDetails=()=>({version:1,source:'snote',endTime:null,timeZone:'Asia/Seoul',location:'',reminders:{useDefault:false,overrides:[]},color:null,recurrenceRules:[],externalRecurrence:false});
 function richDetails(value,{nested=false}={}){
  if(!object(value)||value.version!==1||!['snote','google','business'].includes(value.source)||value.endTime!==null&&!isTime(value.endTime)||typeof value.externalRecurrence!=='boolean')fail('SCHEDULE_INVALID_EVENT');
  const zone=zoneName(value.timeZone);
  if(!Array.isArray(value.recurrenceRules)||value.recurrenceRules.length>100)fail('SCHEDULE_INVALID_EVENT');
  const reminders=googleReminders(value.reminders),recurrenceRules=value.recurrenceRules.map(row=>text(row,8192,{required:true}));
  if(recurrenceRules.reduce((sum,row)=>sum+row.length,0)>65536)fail('SCHEDULE_INVALID_EVENT');
  if(value.color!==null&&(typeof value.color!=='string'||!/^(?:[1-9]|1[01])$/.test(value.color)))fail('SCHEDULE_INVALID_EVENT');
  const out={version:1,source:value.source,endTime:value.endTime,timeZone:zone,location:text(value.location,2048,{multiline:true}),reminders,color:value.color,recurrenceRules,externalRecurrence:value.externalRecurrence};
  for(const key of ['displayTimeZone','sourceTimeZone'])if(Object.hasOwn(value,key))out[key]=zoneName(value[key]);
  for(const key of ['googleEventId','googleRecurringEventId','originalStart'])if(Object.hasOwn(value,key))out[key]=text(value[key],1024,{required:true});
  for(const key of ['calendarOnly','readOnly','allDay','endTimeUnspecified','inferredEnd','exception'])if(Object.hasOwn(value,key)){if(typeof value[key]!=='boolean')fail('SCHEDULE_INVALID_EVENT');out[key]=value[key];}
  for(const [key,max]of [['title',8192],['notes',65536],['startDateTime',100],['endDateTime',100]])if(Object.hasOwn(value,key))out[key]=value[key]===null&&key.endsWith('DateTime')?null:text(value[key],max,{multiline:key==='notes'});
  for(const key of ['masterStartDate','masterEndDate'])if(Object.hasOwn(value,key)){if(!isDate(value[key]))fail('SCHEDULE_INVALID_EVENT');out[key]=value[key];}
  for(const key of ['masterTime','masterEndTime'])if(Object.hasOwn(value,key)){if(value[key]!==null&&!isTime(value[key]))fail('SCHEDULE_INVALID_EVENT');out[key]=value[key];}
  for(const [key,max]of [['masterTitle',8192],['masterNotes',65536]])if(Object.hasOwn(value,key))out[key]=text(value[key],max,{multiline:key==='masterNotes'});
  if(Object.hasOwn(value,'masterDetails')){if(nested||!object(value.masterDetails)||Object.keys(value.masterDetails).some(key=>key.startsWith('master')))fail('SCHEDULE_INVALID_EVENT');out.masterDetails=richDetails(value.masterDetails,{nested:true});}
  if(Object.hasOwn(value,'originalStartTime'))out.originalStartTime=googleDate(value.originalStartTime);
  if(Object.hasOwn(value,'googleOriginal'))out.googleOriginal=googleOriginal(value.googleOriginal);
  if(new TextEncoder().encode(JSON.stringify(out)).length>(out.masterDetails?393216:131072))fail('SCHEDULE_INVALID_EVENT');return out;
 }
 function googleReminders(value){
  if(Array.isArray(value))value={useDefault:false,overrides:value};
  if(!object(value)||typeof value.useDefault!=='boolean'||value.overrides!==undefined&&!Array.isArray(value.overrides))fail('SCHEDULE_INVALID_EVENT');
  const rows=value.overrides||[];if(rows.length>5)fail('SCHEDULE_INVALID_EVENT');
  const unique=new Map();for(const row of rows){if(!object(row)||!['popup','email'].includes(row.method)||!Number.isInteger(row.minutes)||row.minutes<0||row.minutes>40320)fail('SCHEDULE_INVALID_EVENT');unique.set(row.method+':'+row.minutes,{method:row.method,minutes:row.minutes});}
  return {useDefault:value.useDefault,overrides:value.useDefault?[]:[...unique.values()].sort((a,b)=>a.method.localeCompare(b.method)||a.minutes-b.minutes)};
 }
 function googleDate(value){
  if(!object(value))fail('SCHEDULE_INVALID_EVENT');const out={};
  if(Object.hasOwn(value,'date')){if(!isDate(value.date))fail('SCHEDULE_INVALID_EVENT');out.date=value.date;}
  if(Object.hasOwn(value,'dateTime')){const dt=text(value.dateTime,100,{required:true});if(!isDate(dt.slice(0,10))||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/.test(dt)||!Number.isFinite(Date.parse(dt)))fail('SCHEDULE_INVALID_EVENT');out.dateTime=dt;}
  if(!!out.date===!!out.dateTime)fail('SCHEDULE_INVALID_EVENT');
  if(Object.hasOwn(value,'timeZone'))out.timeZone=zoneName(value.timeZone);return out;
 }
 function googleOriginal(value){
  if(!object(value))fail('SCHEDULE_INVALID_EVENT');const out={};
  for(const [key,max]of [['summary',8192],['description',65536],['location',2048],['colorId',2],['status',20],['id',1024],['iCalUID',1024],['recurringEventId',1024],['etag',1024],['updated',100]])if(Object.hasOwn(value,key))out[key]=text(value[key],max,{multiline:key==='description'||key==='location'});
  for(const key of ['start','end','originalStartTime'])if(Object.hasOwn(value,key))out[key]=googleDate(value[key]);
  if(Object.hasOwn(value,'recurrence')){if(!Array.isArray(value.recurrence)||value.recurrence.length>100)fail('SCHEDULE_INVALID_EVENT');out.recurrence=value.recurrence.map(row=>text(row,8192,{required:true}));if(out.recurrence.reduce((sum,row)=>sum+row.length,0)>65536)fail('SCHEDULE_INVALID_EVENT');}
  if(Object.hasOwn(value,'reminders'))out.reminders=googleReminders(value.reminders);
  if(Object.hasOwn(value,'sequence')){if(!Number.isSafeInteger(value.sequence)||value.sequence<0)fail('SCHEDULE_INVALID_EVENT');out.sequence=value.sequence;}
  for(const key of ['endTimeUnspecified'])if(Object.hasOwn(value,key)){if(typeof value[key]!=='boolean')fail('SCHEDULE_INVALID_EVENT');out[key]=value[key];}return out;
 }
 function event(value,{stored=false,projection=false,rich=false}={}){
  if(!object(value)||typeof value.id!=='string'||!UUID.test(value.id)||!isDate(value.eventDate)||typeof value.completed!=='boolean'||
   value.time!==null&&(typeof value.time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time)))fail('SCHEDULE_INVALID_EVENT');
  const endDate=value.endDate??value.eventDate,recurrence=value.recurrence??'none';if(!isDate(endDate)||endDate<value.eventDate||!RECURRENCES.includes(recurrence)||recurrence!=='none'&&daysBetween(value.eventDate,endDate)>365)fail('SCHEDULE_INVALID_EVENT');
  const out={id:value.id.toLowerCase(),title:text(value.title,100,{required:true}),eventDate:value.eventDate,endDate,recurrence,time:value.time,
   notes:text(value.notes,2000,{multiline:true}),completed:value.completed,revision:revision(value.revision,{draft:!stored})};
  if(rich&&Object.hasOwn(value,'extended'))out.extended=richDetails(value.extended);
  if(stored){for(const name of ['createdAt','updatedAt']){
   const timestamp=value[name];if(typeof timestamp!=='string'||!isDate(timestamp.slice(0,10))||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(timestamp)||!Number.isFinite(Date.parse(timestamp)))fail('SCHEDULE_ACK_INVALID');out[name]=timestamp;
  }}if(projection&&['seriesId','occurrenceId','occurrenceStartDate','occurrenceEndDate'].some(key=>Object.hasOwn(value,key))){
   const details=out.extended,external=rich&&googleOccurrence(value.occurrenceId)&&details?.source==='google'&&details.externalRecurrence===true&&details.googleEventId===value.occurrenceId.slice(7);
   const exception=rich&&details?.exception===true&&value.occurrenceId===out.id+'@'+details.originalStart&&validOccurrence(out,details.originalStart,addDays(details.originalStart,daysBetween(out.eventDate,out.endDate)));
   if(value.seriesId!==out.id||!(external||exception?isDate(value.occurrenceStartDate)&&isDate(value.occurrenceEndDate)&&value.occurrenceEndDate>=value.occurrenceStartDate:value.occurrenceId===out.id+'@'+value.occurrenceStartDate&&validOccurrence(out,value.occurrenceStartDate,value.occurrenceEndDate)))fail('SCHEDULE_ACK_INVALID');
   for(const key of ['seriesId','occurrenceId','occurrenceStartDate','occurrenceEndDate'])out[key]=value[key];
  }return out;
 }
 function uuid(){if(typeof root.crypto?.randomUUID==='function')return root.crypto.randomUUID();if(!root.crypto?.getRandomValues)fail('SCHEDULE_UNAVAILABLE');const b=root.crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
 function newEvent(values={}){
  if(!object(values))fail('SCHEDULE_INVALID_EVENT');const day=values.eventDate??businessDate();if(!isDate(day))fail('SCHEDULE_INVALID_DATE');
  return {id:uuid(),title:'',eventDate:day,endDate:values.endDate??day,recurrence:values.recurrence??'none',time:null,notes:'',completed:false,...values,revision:0,updatedAt:null};
 }
 const payload=(value,rich=false)=>{const out=Object.fromEntries(['id','title','notes','eventDate','endDate','recurrence','time','completed'].map(key=>[key,value[key]]));if(rich&&value.extended){const details=value.extended;out.extended=Object.fromEntries(['version','endTime','timeZone','displayTimeZone','sourceTimeZone','location','reminders','color','recurrenceRules','externalRecurrence','title','notes','startDateTime','endDateTime','allDay','endTimeUnspecified','inferredEnd'].filter(key=>Object.hasOwn(details,key)).map(key=>[key,details[key]]));}return out;};
 const comparison=(value,rich)=>{const out=payload(value,rich);if(out.extended)for(const key of ['startDateTime','endDateTime'])if(out.extended[key]===null)delete out.extended[key];return out;};
 const equal=(a,b,rich=false)=>JSON.stringify(comparison(a,rich))===JSON.stringify(comparison(b,rich));
 const sameScope=(a,b)=>!!a&&!!b&&['key','actorId','companyId','role','ready'].every(key=>a[key]===b[key]);
 function validContext(value){return object(value)&&typeof value.key==='string'&&value.key.length>0&&value.key.length<=2000&&UUID.test(value.actorId||'')&&UUID.test(value.companyId||'')&&['dealer','admin','accountant'].includes(value.role)&&value.ready===true;}
 function scopeAck(result,ctx){if(!object(result)||result.companyId!==ctx.companyId||result.ownerId!==ctx.actorId)fail('SCHEDULE_ACK_INVALID');}
 function businessOverlays(rows,{complete=false}={}){
  if(rows===undefined)return [];if(!Array.isArray(rows)||!complete&&rows.length>1000)fail('SCHEDULE_ACK_INVALID');const seen=new Set();
  return rows.map(row=>{
   if(!object(row)||typeof row.sourceKey!=='string'||!/^(?:car_purchase|car_contract|car_sale|customer_handover):[^:\u0000-\u001f\u007f]{1,255}$/.test(row.sourceKey)||seen.has(row.sourceKey)||typeof row.deleted!=='boolean')fail('SCHEDULE_ACK_INVALID');seen.add(row.sourceKey);
   const rev=revision(row.revision),out={sourceKey:row.sourceKey,deleted:row.deleted,revision:rev,event:null};
   if(row.deleted){if(row.event!=null)fail('SCHEDULE_ACK_INVALID');return out;}
   if(!object(row.event)||typeof row.event.id!=='string'||!row.event.id.length||row.event.id.length>1024||/[\u0000-\u001f\u007f]/.test(row.event.id))fail('SCHEDULE_ACK_INVALID');
   // Business IDs belong to their original business collection, not the schedule UUID namespace.
   const normalized=event({...row.event,id:'00000000-0000-4000-8000-000000000000',revision:rev},{rich:true});
   if(normalized.recurrence!=='none'||normalized.extended?.source!=='business'||normalized.extended.calendarOnly!==true)fail('SCHEDULE_ACK_INVALID');
   out.event={...normalized,id:row.event.id};return out;
  });
 }
 function listAck(result,ctx,month,{rich=false}={}){
  scopeAck(result,ctx);const range=monthRange(month),v4=rich&&result.schemaVersion===4,v3=rich&&(result.schemaVersion===3||v4),v2=result.schemaVersion===2||v3;
  if(v4&&(result.complete!==true||!Array.isArray(result.businessOverlays)))fail('SCHEDULE_ACK_INVALID');
  if(Object.hasOwn(result,'liveRevision')&&!liveToken(result.liveRevision))fail('SCHEDULE_ACK_INVALID');
  if(result.schemaVersion!==undefined&&!v2||result.month!==month||!isDate(result.today)||result.rangeStart!==range.rangeStart||result.rangeEnd!==range.rangeEnd||!object(result.counts)||!object(result.truncated)||!object(result.dayCounts))fail('SCHEDULE_ACK_INVALID');
  if(v3&&(!object(result.instanceState)||typeof result.instanceState.pending!=='boolean'||result.instanceState.rangeStart!==range.rangeStart||result.instanceState.rangeEnd!==range.rangeEnd))fail('SCHEDULE_ACK_INVALID');
  const arrays={calendar:result.events,today:result.todayEvents,upcoming:result.upcomingEvents,overdue:result.overdueEvents},seen=new Map(),seriesSeen=new Map();
  for(const key of keys){
   const limit=key==='calendar'?MAX_EVENTS:SIDE_LIMIT,count=result.counts[key];if(!Number.isSafeInteger(count)||count<0||typeof result.truncated[key]!=='boolean'||result.truncated[key]!==(!v4&&count>limit)||!Array.isArray(arrays[key])||arrays[key].length!==(v4?count:Math.min(count,limit)))fail('SCHEDULE_ACK_INVALID');
   const local=new Set();arrays[key]=arrays[key].map(row=>{
    let item=event(row,{stored:true,projection:true,rich:v3});if(v3&&!item.extended)fail('SCHEDULE_ACK_INVALID');
    if(v2&&!item.occurrenceId||!v2&&(item.recurrence!=='none'||item.endDate!==item.eventDate))fail('SCHEDULE_ACK_INVALID');
    if(!item.occurrenceId)item={...item,seriesId:item.id,occurrenceId:item.id+'@'+item.eventDate,occurrenceStartDate:item.eventDate,occurrenceEndDate:item.endDate};
    if(local.has(item.occurrenceId))fail('SCHEDULE_ACK_INVALID');local.add(item.occurrenceId);
    const first=item.occurrenceStartDate,last=item.occurrenceEndDate;
    if(key==='calendar'&&(last<range.rangeStart||first>range.rangeEnd)||key==='today'&&(first>result.today||last<result.today)||key==='upcoming'&&(first<=result.today||item.completed)||key==='overdue'&&(last>=result.today||item.completed))fail('SCHEDULE_ACK_INVALID');
    const canonical=event(item,{stored:true,rich:v3}),serial=JSON.stringify(canonical);if(!(v3&&(googleOccurrence(item.occurrenceId)||item.extended?.exception))){if(seriesSeen.has(item.id)&&seriesSeen.get(item.id)!==serial)fail('SCHEDULE_ACK_INVALID');seriesSeen.set(item.id,serial);}
    if(seen.has(item.occurrenceId)&&JSON.stringify(seen.get(item.occurrenceId))!==JSON.stringify(item))fail('SCHEDULE_ACK_INVALID');seen.set(item.occurrenceId,item);return item;
   });
  }
  const days=calendarGrid(month).filter(Boolean),dayKeys=Object.keys(result.dayCounts);if(dayKeys.length!==days.length||dayKeys.some(day=>!days.includes(day)))fail('SCHEDULE_ACK_INVALID');
  let total=0;const dayCounts={};for(const day of days){
   const count=result.dayCounts[day],loaded=arrays.calendar.filter(row=>row.occurrenceStartDate<=day&&row.occurrenceEndDate>=day).length;
   if(!Number.isSafeInteger(count)||count<loaded||count>result.counts.calendar||!result.truncated.calendar&&count!==loaded)fail('SCHEDULE_ACK_INVALID');total+=count;if(!Number.isSafeInteger(total))fail('SCHEDULE_ACK_INVALID');dayCounts[day]=count;
  }
  if(v2?(total<result.counts.calendar||total>result.counts.calendar*days.length):total!==result.counts.calendar)fail('SCHEDULE_ACK_INVALID');
  return freeze({schemaVersion:v4?4:v3?3:v2?2:1,...(v4?{complete:true}:{}),month,today:result.today,...range,items:arrays.calendar,agenda:{today:arrays.today,upcoming:arrays.upcoming,overdue:arrays.overdue,counts:copy(result.counts),truncated:copy(result.truncated)},dayCounts,...(Object.hasOwn(result,'liveRevision')?{liveRevision:result.liveRevision}:{}),...(v3?{instanceState:copy(result.instanceState),businessOverlays:businessOverlays(result.businessOverlays,{complete:v4})}:{})});
 }
 function saveAck(result,ctx,desired,expected,rich=false){scopeAck(result,ctx);if(result.ok!==true||typeof result.duplicate!=='boolean')fail('SCHEDULE_ACK_INVALID');const saved=event(result.event,{stored:true,rich});if(saved.id!==desired.id||saved.revision!==expected+1||!equal(saved,desired,rich))fail('SCHEDULE_ACK_INVALID');return saved;}
 function exceptionAck(result,ctx,id,occurrenceId,desired,expected,cancelled){
  scopeAck(result,ctx);if(result.ok!==true||result.occurrenceId!==occurrenceId||result.cancelled!==cancelled)fail('SCHEDULE_ACK_INVALID');
  const master=event(result.event,{stored:true,rich:true});if(master.id!==id||master.revision!==expected+1)fail('SCHEDULE_ACK_INVALID');
  if(cancelled){if(result.occurrence!==null)fail('SCHEDULE_ACK_INVALID');return {master,occurrence:null};}
  const occurrence=event(result.occurrence,{stored:true,projection:true,rich:true});
  const expectedEvent={...desired,eventDate:occurrence.eventDate,endDate:occurrence.endDate,recurrence:occurrence.recurrence};
  if(occurrence.id!==id||occurrence.occurrenceId!==occurrenceId||occurrence.revision!==expected+1||occurrence.occurrenceStartDate!==desired.eventDate||occurrence.occurrenceEndDate!==desired.endDate||!equal(occurrence,expectedEvent,true))fail('SCHEDULE_ACK_INVALID');
  return {master,occurrence};
 }
 function deleteAck(result,ctx,id,expected){scopeAck(result,ctx);if(result.ok!==true||result.deleted!==true||result.id!==id||result.revision!==expected+1||typeof result.duplicate!=='boolean')fail('SCHEDULE_ACK_INVALID');return {id,revision:result.revision,deleted:true};}
 const known=new Set(['SCHEDULE_CONTEXT_CHANGED','SCHEDULE_EVENT_UNAVAILABLE','SCHEDULE_CONFLICT','SCHEDULE_INVALID_EVENT','SCHEDULE_INVALID_MONTH','SCHEDULE_INVALID_REVISION','SCHEDULE_LIMIT','SCHEDULE_UNAVAILABLE','SCHEDULE_STALE','SCHEDULE_NETWORK','SCHEDULE_TIMEOUT','SCHEDULE_ACK_INVALID','SCHEDULE_BUSY','SCHEDULE_UNCERTAIN_EDIT','SCHEDULE_DESTROYED','SCHEDULE_CLIENT_UPDATE_REQUIRED','SCHEDULE_SNAPSHOT_CHANGED']);
 function codeOf(error){if(known.has(error?.code))return error.code;if(known.has(error?.message))return error.message;const mapped={CONTEXT_CHANGED:'SCHEDULE_CONTEXT_CHANGED',FORBIDDEN:'SCHEDULE_CONTEXT_CHANGED',CONFLICT:'SCHEDULE_CONFLICT',INVALID_DATA:'SCHEDULE_INVALID_EVENT',INVALID_RESPONSE:'SCHEDULE_ACK_INVALID',SETUP_REQUIRED:'SCHEDULE_UNAVAILABLE',NETWORK:'SCHEDULE_NETWORK','42501':'SCHEDULE_CONTEXT_CHANGED','40001':'SCHEDULE_CONFLICT'};return mapped[error?.code]||'SCHEDULE_NETWORK';}
 const errorResult=code=>({ok:false,error:{code}});
 function create(options={}){
  let state=null,epoch=0,alive=true,denied=null;const watchers=[];
  const now=typeof options.now==='function'?options.now:()=>Date.now(),onChange=typeof options.onChange==='function'?options.onChange:()=>{};
  const active=typeof options.isActive==='function'?options.isActive:()=>true;
  const api=()=>options.bridge||root.snoteDealerSchedulerBridge;
  const context=()=>{try{const value=typeof options.context==='function'?options.context():api()?.context?.();return validContext(value)&&active()?value:null;}catch{return null;}};
  function valid(s){if(!alive||state!==s||s.epoch!==epoch||s.api!==api())return false;const latest=context();if(!sameScope(latest,s.context))return false;try{return (options.current||s.api?.current)?.(s.context)===true;}catch{return false;}}
  const visible=()=>root.document?.visibilityState!=='hidden'&&root.document?.hidden!==true&&root.navigator?.onLine!==false;
  function stopLive(s){const live=s?.live;if(!live)return;s.live=null;root.clearTimeout(live.timer);root.clearTimeout(live.poll);live.controller.abort();try{live.unwatch?.();}catch{}}
  function clear(){epoch++;if(state){stopLive(state);for(const job of state.jobs)job.abort();state.cache.clear();state.reads.clear();state.items=[];state.agenda=null;state.uncertain=null;}state=null;}
  function deny(s){denied={context:s.context,api:s.api};clear();}
  const unavailableCode=()=>!alive?'SCHEDULE_DESTROYED':denied?'SCHEDULE_CONTEXT_CHANGED':'SCHEDULE_UNAVAILABLE';
  function ensure(){if(!alive)return null;const ctx=context();if(!ctx){clear();return null;}if(denied){if(denied.api===api()&&sameScope(denied.context,ctx)){if(state)clear();return null;}denied=null;}if(state&&!valid(state))clear();if(!state)state={epoch,key:ctx.key,context:{...ctx},api:api(),month:businessDate(now()).slice(0,7),status:'idle',items:[],agenda:null,dayCounts:{},today:null,rangeStart:null,rangeEnd:null,schemaVersion:null,instanceState:null,businessOverlays:[],error:null,stale:false,refreshError:null,verifiedAt:null,uncertain:null,cache:new Map(),reads:new Map(),jobs:new Set(),readJobs:new Set(),resumeRead:false,mutation:null,version:0};return state;}
  function snapshot(){const s=ensure();return freeze(s?copy({key:s.key,month:s.month,status:s.status,items:s.items,agenda:s.agenda,dayCounts:s.dayCounts,today:s.today,rangeStart:s.rangeStart,rangeEnd:s.rangeEnd,schemaVersion:s.schemaVersion,instanceState:s.instanceState,businessOverlays:s.businessOverlays,error:s.error,stale:s.stale,refreshError:s.refreshError,verifiedAt:s.verifiedAt,uncertain:!!s.uncertain}):{key:null,month:null,status:'unavailable',items:[],agenda:null,dayCounts:{},today:null,rangeStart:null,rangeEnd:null,schemaVersion:null,instanceState:null,businessOverlays:[],error:{code:unavailableCode()},stale:false,refreshError:null,verifiedAt:null,uncertain:false});}
  function emit(){try{onChange(snapshot());}catch{/* A view callback cannot alter an authenticated operation. */}}
  function hasVerified(s){return s.verifiedAt!==null&&s.rangeStart&&s.rangeEnd;}
  function apply(s,value,{at=now(),fromCache=false}={}){s.items=value.items;s.agenda=value.agenda;s.dayCounts=value.dayCounts;s.today=value.today;s.rangeStart=value.rangeStart;s.rangeEnd=value.rangeEnd;s.schemaVersion=value.schemaVersion;s.instanceState=value.instanceState||null;s.businessOverlays=value.businessOverlays||[];s.verifiedAt=at;if(!fromCache){s.stale=false;s.refreshError=null;}s.liveRevision=value.liveRevision??null;if(!liveToken(s.liveRevision)){stopLive(s);return;}startLive(s);}
  function scheduleLive(s){
   const live=s.live;if(!live||!valid(s)||!visible()||live.timer||live.job||s.mutation||s.reads.has(s.month)||!live.check&&!newer(live.target,s.liveRevision))return;
   live.timer=root.setTimeout(()=>{live.timer=null;void reconcileLive(s,live);},150);
  }
  function queueLive(s,token=null,check=false){const live=s.live;if(!live||!valid(s)||!visible())return;if(liveToken(token)&&newer(token,live.target)){live.target=token;invalidateCache(s);}live.check=live.check||check;scheduleLive(s);}
  function startLive(s){
   if(!valid(s)||!visible()||!liveToken(s.liveRevision)||s.liveUnavailable||typeof s.api?.watch!=='function'||typeof s.api?.revision!=='function')return;
   if(s.live){scheduleLive(s);return;}
   const live={target:s.liveRevision,check:true,stalls:0,timer:null,poll:null,job:null,unwatch:null,controller:new AbortController()};s.live=live;
   try{live.unwatch=s.api.watch(s.context,token=>queueLive(s,token),status=>{if(status==='SUBSCRIBED')queueLive(s,null,true);});}catch{/* A visible revision check recovers an unavailable socket. */}
   const poll=()=>{if(s.live!==live||!valid(s)||!visible())return;live.poll=root.setTimeout(()=>{live.poll=null;queueLive(s,null,true);poll();},60000);};poll();scheduleLive(s);
  }
  function reconcileLive(s,live){
   if(s.live!==live||!valid(s)||!visible())return Promise.resolve();
   let failed=false;const job=Promise.resolve().then(async()=>{
    if(live.check){live.check=false;live.stalls=0;const result=await call(s,'revision',[],undefined,live.controller.signal);scopeAck(result,s.context);if(result.ok!==true||!liveToken(result.revision))fail('SCHEDULE_ACK_INVALID');if(s.live!==live||!valid(s)||!visible())return;if(newer(result.revision,live.target)){live.target=result.revision;invalidateCache(s);}}
    if(s.live!==live||!valid(s)||!visible()||s.mutation||s.reads.has(s.month)||!newer(live.target,s.liveRevision)&&!s.refreshError)return;
    const before=s.liveRevision,result=await read(s,s.month,{force:true,quiet:true,signal:live.controller.signal});if(s.live!==live||!liveToken(s.liveRevision))return;if(!result.ok)failed=true;else if(newer(live.target,s.liveRevision)){live.stalls=newer(s.liveRevision,before)?0:live.stalls+1;if(live.stalls>1)failed=true;}else live.stalls=0;
   }).catch(error=>{failed=true;if(s.live!==live||!valid(s)||!visible())return;const code=codeOf(error);if(code==='SCHEDULE_CONTEXT_CHANGED'){deny(s);emit();}else if(code==='SCHEDULE_UNAVAILABLE'){s.liveUnavailable=true;stopLive(s);}}).finally(()=>{if(s.live===live&&live.job===job){live.job=null;if(!failed)scheduleLive(s);}});live.job=job;return job;
  }
  function invalidateCache(s){for(const cached of s.cache.values())cached.stale=true;}
  function remember(s,month,value){s.cache.delete(month);s.cache.set(month,{at:now(),value,stale:false});while(s.cache.size>6)s.cache.delete(s.cache.keys().next().value);}
  function call(s,method,args,version,signal){
   const controller=new AbortController(),readJob=['listMonth','revision'].includes(method);s.jobs.add(controller);if(readJob)s.readJobs.add(controller);let timer,onAbort;
   const cancel=()=>controller.abort();if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',cancel,{once:true});
   const validJob=()=>valid(s)&&(version===undefined||s.version===version);
   const aborted=new Promise((_,reject)=>{onAbort=()=>reject(failure('SCHEDULE_STALE'));controller.signal.addEventListener('abort',onAbort,{once:true});});
   const work=Promise.resolve().then(()=>{if(controller.signal.aborted||!validJob()||readJob&&!visible())fail('SCHEDULE_STALE');const names={listMonth:'readMonth',save:'saveEvent',remove:'deleteEvent',exception:'saveException'},fn=options[names[method]]||s.api?.[method];if(typeof fn!=='function')fail('SCHEDULE_UNAVAILABLE');return fn.call(s.api,s.context,...args,...(['listMonth','revision'].includes(method)?[{signal:controller.signal}]:[]));});
   // A trusted paged bridge bounds each HTTP page and validates progress; its
   // complete collection can legitimately take longer than one page deadline.
   const paged=method==='listMonth'&&s.api?.pagedReads===true&&!Number.isFinite(options.timeoutMs);
   const timed=new Promise((_,reject)=>{if(!paged)timer=root.setTimeout(()=>reject(failure('SCHEDULE_TIMEOUT')),Number.isFinite(options.timeoutMs)?Math.max(1,options.timeoutMs):TIMEOUT);});
   return Promise.race([work,aborted,timed]).then(value=>{if(controller.signal.aborted||!validJob())fail('SCHEDULE_STALE');return value;}).finally(()=>{root.clearTimeout(timer);controller.signal.removeEventListener('abort',onAbort);signal?.removeEventListener('abort',cancel);s.jobs.delete(controller);if(readJob)s.readJobs.delete(controller);});
  }
  function resumeRead(s){if(!valid(s)||!visible()||!s.resumeRead||s.mutation||s.reads.has(s.month))return;s.resumeRead=false;if(!hasVerified(s))void read(s,s.month,{force:true});}
  function read(s,month,{force=false,publish=true,quiet=false,signal}={}){
   if(!valid(s))return Promise.resolve(errorResult('SCHEDULE_STALE'));
   const pending=s.reads.get(month);if(pending)return pending;
   const cached=s.cache.get(month);if(!force&&!s.stale&&!s.refreshError&&cached&&!cached.stale&&now()-cached.at<CACHE_MS&&cached.at<=now()&&cached.value.today===businessDate(now())){if(publish&&s.month===month){apply(s,cached.value,{at:cached.at,fromCache:true});s.status='ready';s.error=null;emit();}return Promise.resolve({ok:true,data:cached.value,cached:true});}
  const version=s.version;
   const job=Promise.resolve().then(async()=>{
    try{if(publish&&s.month!==month)return errorResult('SCHEDULE_STALE');const raw=await call(s,'listMonth',[month],version,signal);let result;try{result=listAck(raw,s.context,month,{rich:s.api?.schemaVersion===3});}catch{fail('SCHEDULE_ACK_INVALID');}if(!valid(s)||s.version!==version||signal?.aborted)return errorResult('SCHEDULE_STALE');remember(s,month,result);if(publish&&s.month===month){apply(s,result);s.status='ready';s.error=null;emit();}return {ok:true,data:result};}
    catch(error){const code=valid(s)&&s.version===version?codeOf(error):'SCHEDULE_STALE';if(code==='SCHEDULE_CONTEXT_CHANGED'&&valid(s)){deny(s);emit();}if(publish&&valid(s)&&s.version===version&&s.month===month&&!signal?.aborted){if(hasVerified(s)){s.status='ready';s.error=null;s.stale=true;s.refreshError={code};}else{s.status='error';s.error={code};}emit();}return errorResult(code);}
    finally{if(s.reads.get(month)===job)s.reads.delete(month);resumeRead(s);scheduleLive(s);}
   });s.reads.set(month,job);if(publish&&!(s.month===month&&hasVerified(s))){s.status='loading';s.error=null;emit();}return job;
  }
  function refresh({month,force=false}={}){
   const s=ensure();if(!s)return Promise.resolve(errorResult(unavailableCode()));
   if(s.mutation)return Promise.resolve(errorResult('SCHEDULE_BUSY'));month=month??s.month;if(!isMonth(month))return Promise.resolve(errorResult('SCHEDULE_INVALID_MONTH'));
   if(s.month!==month){for(const job of s.readJobs)job.abort();s.month=month;s.refreshError=null;const cached=s.cache.get(month);if(cached){s.stale=force||cached.stale===true||now()-cached.at>=CACHE_MS||cached.at>now()||cached.value.today!==businessDate(now());apply(s,cached.value,{at:cached.at,fromCache:true});s.status='ready';s.error=null;emit();}else{s.items=[];s.agenda=null;s.dayCounts={};s.rangeStart=s.rangeEnd=null;s.instanceState=null;s.businessOverlays=[];s.today=null;s.schemaVersion=null;s.verifiedAt=null;s.stale=false;}}return read(s,month,{force});
  }
  function reconcile(){const s=ensure();if(!s||!visible()||!liveToken(s.liveRevision)||s.liveUnavailable||typeof s.api?.watch!=='function'||typeof s.api?.revision!=='function')return false;startLive(s);queueLive(s,null,true);return true;}
  function patchKnown(value,{saved,deleted,id,individual,occurrenceId,expected}){
   const matches=row=>individual?row.occurrenceId===occurrenceId:row.id===id;
   const nativeSingle=saved&&!saved.extended?.externalRecurrence&&saved.recurrence==='none';
   const exact=individual?saved:nativeSingle?projectSeries(saved,saved.eventDate,saved.endDate)[0]:null;
   const canProject=saved&&(individual||nativeSingle||expected===0&&!saved.extended?.externalRecurrence);
   let items=value.items;
   if(deleted)items=items.filter(row=>!matches(row));
   else if(canProject){items=items.filter(row=>!matches(row));if(value.rangeStart&&value.rangeEnd){if(individual){if(saved.occurrenceEndDate>=value.rangeStart&&saved.occurrenceStartDate<=value.rangeEnd)items.push(saved);}else items.push(...projectSeries(saved,value.rangeStart,value.rangeEnd));}}
   // An existing recurring series can have exceptions not present in this
   // snapshot. Retain those known rows until the authoritative refresh succeeds.
   const agenda=value.agenda&&{...value.agenda};
   if(agenda&&(deleted||exact))for(const key of ['today','upcoming','overdue']){
    const prior=agenda[key]||[];let rows=prior.filter(row=>!matches(row));
    const qualifies=exact&&(key==='today'?exact.occurrenceStartDate<=value.today&&exact.occurrenceEndDate>=value.today:key==='upcoming'?exact.occurrenceStartDate>value.today&&!exact.completed:exact.occurrenceEndDate<value.today&&!exact.completed);
    if(qualifies){const sameSeries=key==='today'?-1:rows.findIndex(row=>row.id===id);if(sameSeries<0)rows.push(exact);else if(key==='upcoming'?exact.occurrenceStartDate<rows[sameSeries].occurrenceStartDate:exact.occurrenceStartDate>rows[sameSeries].occurrenceStartDate)rows[sameSeries]=exact;}
    agenda[key]=rows;
   }
   return {...value,items,agenda};
  }
  function beginMutation(kind,input,{scope}={}){
   const s=ensure();if(!s)return Promise.resolve(errorResult(unavailableCode()));
   const rich=s.api?.schemaVersion===3&&s.schemaVersion!==1&&s.schemaVersion!==2;let desired,id,expected,occurrenceId=null,source=null,individual=false;
   try{if(scope!==undefined&&!['series','occurrence'].includes(scope))fail('SCHEDULE_INVALID_EVENT');
    individual=scope==='occurrence'||scope!=='series'&&googleOccurrence(input?.occurrenceId);
    if(kind==='save'){if(!rich&&Object.hasOwn(input||{},'extended'))fail('SCHEDULE_CLIENT_UPDATE_REQUIRED');desired=event(individual?{...input,recurrence:'none'}:input,{rich});id=desired.id;expected=desired.revision;}else{if(!object(input)||!UUID.test(input.id||''))fail('SCHEDULE_INVALID_EVENT');id=input.id.toLowerCase();expected=revision(input.revision);}
    const rows=[...s.items,...(s.agenda?.today||[]),...(s.agenda?.upcoming||[]),...(s.agenda?.overdue||[])];source=individual&&s.uncertain?.id===id&&s.uncertain.occurrenceId===input.occurrenceId?s.uncertain.source:null;source=source||rows.find(row=>row.id===id&&(!individual||row.occurrenceId===input.occurrenceId));
    if(desired&&rich&&!desired.extended)desired={...desired,extended:copy(source?.extended||defaultDetails())};
    if(source?.extended?.readOnly||desired?.extended?.readOnly)fail('SCHEDULE_EVENT_UNAVAILABLE');
    if(individual){if(!rich||typeof (options.saveException||s.api?.exception)!=='function')fail('SCHEDULE_CLIENT_UPDATE_REQUIRED');occurrenceId=input.occurrenceId;
     if(!source||source.revision!==expected||!(googleOccurrence(occurrenceId)||occurrenceId===id+'@'+(source.extended?.originalStart||source.occurrenceStartDate)))fail('SCHEDULE_INVALID_EVENT');
     if(kind==='save')desired={...desired,recurrence:source.recurrence};
    }
    if(expected>=MAX_REVISION)fail('SCHEDULE_INVALID_REVISION');
   }catch(error){return Promise.resolve(errorResult(codeOf(error)));}
   const fingerprint=JSON.stringify([kind,id,expected,desired?payload(desired,rich):null,...(individual?[occurrenceId]:[])]);
   if(s.mutation)return s.mutation.fingerprint===fingerprint?s.mutation.promise:Promise.resolve(errorResult('SCHEDULE_BUSY'));
   if(s.uncertain&&s.uncertain.id===id&&s.uncertain.fingerprint!==fingerprint)return Promise.resolve({...errorResult('SCHEDULE_UNCERTAIN_EDIT'),eventId:id,uncertain:true});
   for(const job of s.readJobs)job.abort();s.version++;s.reads.clear();invalidateCache(s);s.status='saving';s.error=null;const operation={fingerprint,promise:null};s.mutation=operation;
   operation.promise=Promise.resolve().then(async()=>{
    let saved=null,masterEvent=null,deleted=null,problem=null,uncertain=false,verifiedRead=null;
    try{
     const result=await call(s,individual?'exception':kind,individual?[id,occurrenceId,desired?payload(desired,rich):null,expected,kind==='remove']:kind==='save'?[payload(desired,rich),expected]:[id,expected]);
     try{if(individual){const ack=exceptionAck(result,s.context,id,occurrenceId,desired,expected,kind==='remove');masterEvent=ack.master;if(kind==='save')saved=ack.occurrence;else deleted={id,occurrenceId,revision:masterEvent.revision,deleted:true};}else if(kind==='save')saved=saveAck(result,s.context,desired,expected,rich);else deleted=deleteAck(result,s.context,id,expected);}catch{fail('SCHEDULE_ACK_INVALID');}
    }catch(error){
     if(!valid(s))return errorResult('SCHEDULE_STALE');const code=codeOf(error),definite=['SCHEDULE_CONTEXT_CHANGED','SCHEDULE_EVENT_UNAVAILABLE','SCHEDULE_CONFLICT','SCHEDULE_INVALID_EVENT','SCHEDULE_INVALID_MONTH','SCHEDULE_INVALID_REVISION','SCHEDULE_LIMIT','SCHEDULE_UNAVAILABLE','SCHEDULE_CLIENT_UPDATE_REQUIRED'].includes(code);
     problem=code;uncertain=!definite;
     if(code==='SCHEDULE_CONTEXT_CHANGED'){deny(s);emit();return errorResult(code);}
     if(uncertain&&kind==='save'){
      const result=await read(s,desired.eventDate.slice(0,7),{force:true,publish:false});if(!valid(s))return errorResult('SCHEDULE_STALE');
      if(result.ok){verifiedRead=result.data;const matched=[...result.data.items,...result.data.agenda.today,...result.data.agenda.upcoming,...result.data.agenda.overdue].find(row=>row.id===id&&(!individual||row.occurrenceId===occurrenceId));const comparable=individual&&matched?{...desired,eventDate:matched.eventDate,endDate:matched.endDate,recurrence:matched.recurrence}:desired;if(matched&&matched.revision===expected+1&&(!individual||matched.occurrenceStartDate===desired.eventDate&&matched.occurrenceEndDate===desired.endDate)&&equal(matched,comparable,rich)){saved=event(matched,{stored:true,projection:individual,rich});problem=null;uncertain=false;}}
     }
    }
    if(!valid(s))return errorResult('SCHEDULE_STALE');
    s.uncertain=uncertain?{id,fingerprint,...(individual?{occurrenceId,source}: {})}:null;
    const refreshed=verifiedRead?.month===s.month?{ok:true,data:verifiedRead}:await read(s,s.month,{force:true,publish:false});if(!valid(s))return errorResult('SCHEDULE_STALE');
    if(!refreshed.ok&&refreshed.error.code==='SCHEDULE_CONTEXT_CHANGED'){s.status='error';s.error={code:'SCHEDULE_CONTEXT_CHANGED'};emit();return errorResult('SCHEDULE_CONTEXT_CHANGED');}
    const change={saved,deleted,id,individual,occurrenceId,expected};
    if(saved||deleted)for(const cached of s.cache.values())if(cached.stale)cached.value=freeze(patchKnown(cached.value,change));
    if(refreshed.ok)apply(s,refreshed.data);
    else{
     if(saved||deleted){const patched=patchKnown(s,change);s.items=patched.items;s.agenda=patched.agenda;}
     if(hasVerified(s)){s.stale=true;s.refreshError={code:refreshed.error.code};}
    }
    const ok=!!(saved||deleted);s.status=hasVerified(s)?'ready':'error';s.error=problem?{code:problem,uncertain}:refreshed.ok||hasVerified(s)?null:{code:refreshed.error.code};emit();
    return ok?{ok:true,...(saved?{event:copy(saved)}:{...deleted}),...(masterEvent?{masterEvent:copy(masterEvent)}:{}),...(refreshed.ok?{}:{refreshError:refreshed.error})}:{ok:false,error:{code:problem||'SCHEDULE_NETWORK'},eventId:id,uncertain};
   }).finally(()=>{if(valid(s)&&s.mutation===operation){s.mutation=null;emit();resumeRead(s);scheduleLive(s);}});emit();return operation.promise;
  }
  function reset(){clear();emit();}
  function destroy(){clear();alive=false;for(const [target,name,listener]of watchers)target.removeEventListener?.(name,listener);emit();}
  if(typeof root.addEventListener==='function')for(const name of ['snote:auth-reset','pagehide','snote:route-changed']){const listener=event=>{if(name!=='snote:route-changed'||event.detail?.page!=='dashboard')reset();};root.addEventListener(name,listener);watchers.push([root,name,listener]);}
  for(const [target,names]of [[root.document,['visibilitychange']],[root,['online','offline','focus','pageshow']]])if(typeof target?.addEventListener==='function')for(const name of names){const listener=()=>{const s=state;if(!s)return;if(!valid(s)){clear();emit();return;}if(!visible()){stopLive(s);for(const job of s.readJobs)job.abort();}else{if(!hasVerified(s)){s.resumeRead=true;resumeRead(s);}startLive(s);queueLive(s,null,true);}};target.addEventListener(name,listener);watchers.push([target,name,listener]);}
  return Object.freeze({refresh,reconcile,snapshot,newEvent,upsert:(input,settings)=>beginMutation('save',input,settings),remove:(input,settings)=>beginMutation('remove',input,settings),reset,destroy});
 }
 const model=Object.freeze({businessDate,isDate,isMonth,shiftMonth,calendarGrid,monthRange,event,newEvent,occurrences,repeatDate,extended:richDetails,defaultExtended:defaultDetails,maxRecurringDays:366,recurrences:RECURRENCES,maxRevision:MAX_REVISION});
 return Object.freeze({create,newEvent,model});
});
