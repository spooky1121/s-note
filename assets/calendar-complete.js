/* Complete private calendar reads. Bounded pages never become a partial success. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.SnoteCalendarComplete)root.SnoteCalendarComplete=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const SECTIONS=['calendar','today','upcoming','overdue','businessOverlays'];
 const ARRAYS={calendar:'events',today:'todayEvents',upcoming:'upcomingEvents',overdue:'overdueEvents',businessOverlays:'businessOverlays'};
 const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const token=value=>typeof value==='string'&&/^(?:0|[1-9]\d{0,18})$/.test(value);
 const integer=value=>Number.isSafeInteger(value)&&value>=0;
 const fail=(code='INVALID_RESPONSE')=>{throw Object.assign(Error(code),{code});};
 const stable=value=>JSON.stringify(value,(_,item)=>object(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
 function metadata(value,context,month,model){
  if(!object(value)||value.companyId!==context.companyId||value.ownerId!==context.actorId||value.month!==month||!model.isDate(value.today)||!object(value.counts)||!object(value.dayCounts)||!object(value.instanceState))fail();
  if(value.actorRole!==undefined&&value.actorRole!==context.role)fail('FORBIDDEN');
  const range=model.monthRange(month);if(value.rangeStart!==range.rangeStart||value.rangeEnd!==range.rangeEnd||typeof value.instanceState.pending!=='boolean'||value.instanceState.rangeStart!==range.rangeStart||value.instanceState.rangeEnd!==range.rangeEnd)fail();
  const counts={};for(const key of SECTIONS.slice(0,4)){if(!integer(value.counts[key]))fail();counts[key]=value.counts[key];}
  const days=model.calendarGrid(month).filter(Boolean),keys=Object.keys(value.dayCounts);if(keys.length!==days.length||keys.some(day=>!days.includes(day)))fail();
  let total=0;for(const day of days){if(!integer(value.dayCounts[day])||value.dayCounts[day]>counts.calendar)fail();total+=value.dayCounts[day];if(!Number.isSafeInteger(total))fail();}if(total<counts.calendar||total>counts.calendar*days.length)fail();
  return {companyId:context.companyId,ownerId:context.actorId,actorRole:context.role,month,today:value.today,...range,counts,dayCounts:value.dayCounts,instanceState:value.instanceState};
 }
 function identity(section,row){
  if(!object(row))fail();
  if(section==='businessOverlays'){
   if(typeof row.sourceKey!=='string'||!/^(?:car_purchase|car_contract|car_sale|customer_handover):[^:\u0000-\u001f\u007f]{1,255}$/.test(row.sourceKey)||typeof row.deleted!=='boolean'||!integer(row.revision)||row.revision<1)fail();
   if(row.deleted?row.event!=null:!object(row.event))fail();return row.sourceKey;
  }
  if(typeof row.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.id)||typeof row.occurrenceId!=='string'||!row.occurrenceId||row.occurrenceId.length>1200||/[\u0000-\u001f\u007f]/.test(row.occurrenceId)||!integer(row.revision)||row.revision<1)fail();return row.occurrenceId;
 }
 function append(section,target,rows,seen){
  if(!Array.isArray(rows))fail();for(const row of rows){const id=identity(section,row);if(seen.has(id))fail();seen.add(id);target.push(row);}
 }
 async function read({context,month,loadBase,loadSection,loadRevision,current,signal,model=root.SnoteDealerSchedulerData?.model}={}){
  if(!object(context)||!UUID.test(context.companyId||'')||!UUID.test(context.actorId||'')||!['admin','dealer','accountant'].includes(context.role)||context.ready!==true||typeof context.key!=='string'||!context.key||typeof loadBase!=='function'||!model?.isMonth?.(month)||typeof current!=='function')fail('SETUP_REQUIRED');
  const check=()=>{if(!current())fail('CONTEXT_CHANGED');if(signal?.aborted)fail('SCHEDULE_STALE');};
  for(let attempt=0;attempt<3;attempt++){
   try{
    check();let base,oversized=false;
    try{base=await loadBase();check();}catch(error){check();if(!['RESPONSE_TOO_LARGE','READ_TIMEOUT'].includes(error?.code))throw error;oversized=true;}
    // Legacy clients/RPC fallback retain their old validation path. Only the
    // explicitly versioned current DTO may authorize extra private reads.
    if(!oversized&&base?.schemaVersion!==3){if(base?.schemaVersion===2&&object(base.truncated)&&Object.values(base.truncated).some(value=>value===true))fail('SETUP_REQUIRED');return base;}
    let header=null,revision=null,metaKey=null;
    const arrays={},seen={};for(const section of SECTIONS){arrays[section]=[];seen[section]=new Set();}
    if(!oversized){
     header=metadata(base,context,month,model);if(!object(base.truncated)||Object.hasOwn(base,'liveRevision')&&!token(base.liveRevision))fail();
     for(const section of SECTIONS.slice(0,4)){
      const limit=section==='calendar'?500:50,count=header.counts[section],rows=base[ARRAYS[section]];
      if(typeof base.truncated[section]!=='boolean'||base.truncated[section]!==count>limit||!Array.isArray(rows)||rows.length!==Math.min(count,limit))fail();
      append(section,arrays[section],rows,seen[section]);
     }
     append('businessOverlays',arrays.businessOverlays,base.businessOverlays===undefined?[]:base.businessOverlays,seen.businessOverlays);
     const truncated=SECTIONS.slice(0,4).some(section=>base.truncated[section]);
     if(!truncated&&arrays.businessOverlays.length<=1000)return base;
     if(!truncated)return {...base,schemaVersion:4,complete:true};
     // The legacy ordering did not include occurrenceId for tied exceptions.
     // A truncated prefix is not proof of the new stable page prefix.
     for(const section of SECTIONS.slice(0,4))if(base.truncated[section]){arrays[section]=[];seen[section].clear();}
     if(token(base.liveRevision)){revision=base.liveRevision;metaKey=stable(header);}
     else {oversized=true;header=null;for(const section of SECTIONS){arrays[section]=[];seen[section].clear();}}
    }
    if(typeof loadSection!=='function'||typeof loadRevision!=='function')fail('SETUP_REQUIRED');
    const page=async(section,offset)=>{
     check();const value=await loadSection(section,offset,revision);check();
     if(!object(value)||value.schemaVersion!==1||value.ok!==true||typeof value.actorRole!=='string'||value.section!==section||value.offset!==offset||!integer(value.total)||!token(value.liveRevision)||!Array.isArray(value.items)||value.items.length>256||typeof value.hasMore!=='boolean')fail();
     const candidate=metadata(value,context,month,model),candidateKey=stable(candidate);
     if(revision!==null&&(value.liveRevision!==revision||candidateKey!==metaKey))fail('SCHEDULE_SNAPSHOT_CHANGED');
     if(revision===null){revision=value.liveRevision;header=candidate;metaKey=candidateKey;}
     const end=offset+value.items.length;if(!Number.isSafeInteger(end)||end>value.total||value.hasMore!==(end<value.total)||value.nextOffset!==(value.hasMore?end:null)||value.hasMore&&end<=offset)fail();
     if(new TextEncoder().encode(JSON.stringify(value.items)).byteLength>524288)fail();
     if(section!=='businessOverlays'&&value.total!==header.counts[section])fail('SCHEDULE_SNAPSHOT_CHANGED');
     return value;
    };
    for(const section of SECTIONS){
     let offset=arrays[section].length,total=section==='businessOverlays'?arrays[section].length:header?.counts[section];
     // An oversized base has no trusted complete collection, including overlays.
     if(!oversized&&offset===total)continue;
     while(true){const value=await page(section,offset);if(total!==undefined&&(!oversized||offset>0)&&value.total!==total)fail('SCHEDULE_SNAPSHOT_CHANGED');total=value.total;append(section,arrays[section],value.items,seen[section]);offset=arrays[section].length;if(!value.hasMore){if(offset!==total)fail();break;}}
    }
    check();const latest=await loadRevision();check();if(!object(latest)||latest.ok!==true||latest.companyId!==context.companyId||latest.ownerId!==context.actorId||!token(latest.revision))fail();if(latest.revision!==revision)fail('SCHEDULE_SNAPSHOT_CHANGED');
    return {...(oversized?{}:base),...header,schemaVersion:4,complete:true,liveRevision:revision,truncated:{calendar:false,today:false,upcoming:false,overdue:false},events:arrays.calendar,todayEvents:arrays.today,upcomingEvents:arrays.upcoming,overdueEvents:arrays.overdue,businessOverlays:arrays.businessOverlays};
   }catch(error){check();if(error?.code!=='SCHEDULE_SNAPSHOT_CHANGED'||attempt===2)throw error;}
  }
  fail('SCHEDULE_SNAPSHOT_CHANGED');
 }
 return Object.freeze({read});
});
