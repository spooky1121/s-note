-- Additive complete-section reads. Existing v1/v2/v3 calendar RPCs and rows
-- remain unchanged. The helper retains the current rich projection/owner checks,
-- but pages all rows instead of treating transport limits as calendar limits.
begin;

create function snote_google_calendar_private.section_ref(p_row snote_schedule_private.events,p_start date,p_end date)
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('_sectionKind','native','id',p_row.id,
  'occurrenceId',p_row.id::text||'@'||to_char(p_start,'YYYY-MM-DD'),
  'occurrenceStartDate',to_char(p_start,'YYYY-MM-DD'),'occurrenceEndDate',to_char(p_end,'YYYY-MM-DD'),
  'time',case when p_row.event_time is null then null else to_char(p_row.event_time,'HH24:MI') end,'completed',p_row.completed);
$$;

create function snote_google_calendar_private.section_projection(p_company uuid,p_month text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);base jsonb;rs date;re date;today date:=(clock_timestamp() at time zone 'Asia/Seoul')::date;
 first_day date;grid_start date;grid_size integer;
 c snote_google_calendar_private.connections;e snote_schedule_private.events;z jsonb;rows jsonb:='[]';k text;arr jsonb;counts jsonb:='{}';daycounts jsonb;overlays jsonb;pending boolean:=false;
begin
 -- Header math matches list_events_v2, without projecting its capped arrays a
 -- second time for every transport page. Actor authorization remains explicit.
 if p_month is null or p_month!~'^[0-9]{4}-(0[1-9]|1[0-2])$' or left(p_month,4)='0000' then raise exception 'SCHEDULE_INVALID_MONTH' using errcode='22023';end if;
 first_day:=make_date(left(p_month,4)::integer,right(p_month,2)::integer,1);grid_start:=first_day-extract(dow from first_day)::integer;
 grid_size:=greatest(35,ceil((extract(dow from first_day)+extract(day from first_day+interval'1 month'-interval'1 day'))/7)::integer*7);
 rs:=greatest(grid_start,date'0001-01-01');re:=least(grid_start+grid_size-1,date'9999-12-31');
 base:=jsonb_build_object('ok',true,'companyId',p_company,'ownerId',a,'month',p_month,
  'today',to_char(today,'YYYY-MM-DD'),'rangeStart',to_char(rs,'YYYY-MM-DD'),'rangeEnd',to_char(re,'YYYY-MM-DD'));
 select * into c from snote_google_calendar_private.connections where company_id=p_company and owner_id=a;
 -- The 42-day grid is the bounded materialization boundary. Existing native
 -- recurrence remains anchored/clamped by the old, proven SQL iterator.
 for e in select ev.* from snote_schedule_private.events ev where ev.company_id=p_company and ev.owner_id=a and ev.deleted_at is null loop
  if exists(select 1 from snote_google_calendar_private.event_details d where d.event_id=e.id and d.external_recurrence) then
   if c.id is not null and c.calendar_key is not null then
    insert into snote_google_calendar_private.instance_ranges(connection_id,calendar_key,event_id,google_master_id,range_start,range_end)
    select c.id,c.calendar_key,e.id,m.google_event_id,rs,re from snote_google_calendar_private.event_mappings m where m.connection_id=c.id and m.calendar_key=c.calendar_key and m.event_id=e.id and m.kind='personal' and m.google_event_id is not null on conflict do nothing;
    pending:=pending or exists(select 1 from snote_google_calendar_private.instance_ranges r where r.connection_id=c.id and r.calendar_key=c.calendar_key and r.event_id=e.id and r.range_start=rs and r.range_end=re and not r.complete);
    select coalesce(jsonb_agg(jsonb_build_object('_sectionKind','cache','_sectionEventId',e.id,
     '_sectionConnectionId',c.id,'_sectionCalendarKey',c.calendar_key,'_sectionGoogleId',ic.google_event_id,
     'id',ic.payload->'id','occurrenceId',ic.payload->'occurrenceId','occurrenceStartDate',ic.payload->'occurrenceStartDate',
     'occurrenceEndDate',ic.payload->'occurrenceEndDate','time',ic.payload->'time','completed',ic.payload->'completed')),'[]') into arr
    from snote_google_calendar_private.instance_cache ic where ic.connection_id=c.id and ic.calendar_key=c.calendar_key and ic.event_id=e.id and ic.actual_start<=greatest(re,today+370) and ic.actual_end>=least(rs,today-370)
    and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx left join snote_google_calendar_private.event_mappings xm on xm.connection_id=c.id and xm.calendar_key=c.calendar_key and xm.source_key='exception:'||e.id::text||':'||xx.occurrence_id where xx.event_id=e.id and (xm.id is null or xm.local_revision<>xx.revision or xm.status='pending' or not exists(select 1 from snote_google_calendar_private.instance_ranges covered where covered.connection_id=c.id and covered.calendar_key=c.calendar_key and covered.event_id=e.id and covered.complete and covered.range_start<=xx.original_date and covered.range_end>=xx.original_date and covered.updated_at>=xm.updated_at)) and (xx.occurrence_id='google:'||ic.google_event_id or xx.original_date=coalesce((ic.original_start->>'date')::date,((ic.original_start->>'dateTime')::timestamptz at time zone 'Asia/Seoul')::date)));
    rows:=rows||arr;
   end if;
  elsif e.recurrence='none' then
   -- The legacy iterator always unions this exact one-off occurrence. Retain
   -- its exception suppression, then apply the same exception loop below.
   if not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(e.event_date,'YYYY-MM-DD')) then
    rows:=rows||jsonb_build_array(snote_google_calendar_private.section_ref(e,e.event_date,coalesce(e.end_date,e.event_date)));
   end if;
  else
   select coalesce(jsonb_agg(snote_google_calendar_private.section_ref(e,o.occurrence_start,o.occurrence_end)),'[]') into arr from (
    select distinct occurrence_start,occurrence_end from (
     select * from snote_schedule_private.occurrences(e,rs,re)
     union all select * from snote_schedule_private.occurrences(e,today,today)
     union all (select * from snote_schedule_private.occurrences(e,today+1,today+370) oo where oo.occurrence_start>today and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(oo.occurrence_start,'YYYY-MM-DD')) order by occurrence_start limit 1)
     union all (select * from snote_schedule_private.occurrences(e,today-370,today-1) oo where oo.occurrence_end<today and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(oo.occurrence_start,'YYYY-MM-DD')) order by occurrence_start desc limit 1)
     union all select e.event_date,coalesce(e.end_date,e.event_date) where e.recurrence='none'
    ) all_native where not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(all_native.occurrence_start,'YYYY-MM-DD'))
   )o;rows:=rows||arr;
  end if;
  for z in select jsonb_build_object('_sectionKind','exception','id',e.id,'occurrenceId',x.occurrence_id,
   'occurrenceStartDate',to_char(x.actual_start,'YYYY-MM-DD'),'occurrenceEndDate',to_char(x.actual_end,'YYYY-MM-DD'),
   'time',x.payload->'time','completed',x.payload->'completed')
  from snote_google_calendar_private.schedule_exceptions x left join snote_google_calendar_private.event_mappings xm on xm.connection_id=c.id and xm.calendar_key=c.calendar_key and xm.source_key='exception:'||e.id::text||':'||x.occurrence_id where x.event_id=e.id and not x.cancelled and (not exists(select 1 from snote_google_calendar_private.event_details dd where dd.event_id=e.id and dd.external_recurrence) or xm.id is null or xm.local_revision<>x.revision or xm.status='pending' or not exists(select 1 from snote_google_calendar_private.instance_ranges covered where covered.connection_id=c.id and covered.calendar_key=c.calendar_key and covered.event_id=e.id and covered.complete and covered.range_start<=x.original_date and covered.range_end>=x.original_date and covered.updated_at>=xm.updated_at)) and x.actual_start<=greatest(re,today+370) and x.actual_end>=least(rs,today-370) loop rows:=rows||jsonb_build_array(z);end loop;
 end loop;
 if pending then perform snote_google_calendar_private.enqueue(c.id,'instances');end if;
 for k in select unnest(array['events','todayEvents','upcomingEvents','overdueEvents']) loop
  select coalesce(jsonb_agg(v order by v->>'occurrenceStartDate',v->>'time',v->>'id',v->>'occurrenceId'),'[]') into arr from (
   select v,row_number() over(partition by v->>'id' order by case when k='overdueEvents' then -((v->>'occurrenceStartDate')::date-date'2000-01-01') else ((v->>'occurrenceStartDate')::date-date'2000-01-01') end,v->>'time',v->>'occurrenceId') rn from jsonb_array_elements(rows) v where case k when 'events' then (v->>'occurrenceStartDate')::date<=re and (v->>'occurrenceEndDate')::date>=rs when 'todayEvents' then (v->>'occurrenceStartDate')::date<=today and (v->>'occurrenceEndDate')::date>=today when 'upcomingEvents' then (v->>'occurrenceStartDate')::date>today and not(v->>'completed')::boolean else (v->>'occurrenceEndDate')::date<today and not(v->>'completed')::boolean end
  )t where k in('events','todayEvents') or rn=1;
  counts:=counts||jsonb_build_object(case k when 'events' then 'calendar' when 'todayEvents' then 'today' when 'upcomingEvents' then 'upcoming' else 'overdue' end,jsonb_array_length(arr));
  base:=jsonb_set(base,array[k],arr);
 end loop;
 select coalesce(jsonb_object_agg(to_char(d,'YYYY-MM-DD'),(select count(*) from jsonb_array_elements(rows)v where (v->>'occurrenceStartDate')::date<=d::date and (v->>'occurrenceEndDate')::date>=d::date)),'{}') into daycounts from generate_series(rs::timestamp,re::timestamp,interval'1 day')d;
 select coalesce(jsonb_agg(jsonb_build_object('_sectionKind','business','_sectionMappingId',m.id)
  order by m.source_key,m.id),'[]') into overlays from snote_google_calendar_private.event_mappings m where m.connection_id=c.id and m.calendar_key=c.calendar_key and m.kind='business' and m.calendar_override is not null and m.calendar_override<>'null'::jsonb;
 return base||jsonb_build_object('schemaVersion',3,'counts',counts,'truncated',jsonb_build_object('calendar',(counts->>'calendar')::integer>500,'today',(counts->>'today')::integer>50,'upcoming',(counts->>'upcoming')::integer>50,'overdue',(counts->>'overdue')::integer>50),'dayCounts',daycounts,'businessOverlays',overlays,'instanceState',jsonb_build_object('pending',pending,'rangeStart',base->'rangeStart','rangeEnd',base->'rangeEnd'));
end$$;


-- Hydration happens after collection ordering/offset selection, so one rich
-- master description is not copied into every counted occurrence in memory.
-- This helper is never executable by clients. Its caller derives p_owner from
-- actor(), and every source lookup repeats the company/owner/current-account scope.
create function snote_google_calendar_private.section_hydrate(p_company uuid,p_owner uuid,p_ref jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare k text:=p_ref->>'_sectionKind';e snote_schedule_private.events;x snote_google_calendar_private.schedule_exceptions;
 ic snote_google_calendar_private.instance_cache;m snote_google_calendar_private.event_mappings;v jsonb;
begin
 if k='business' then
  select mm.* into m from snote_google_calendar_private.event_mappings mm
   join snote_google_calendar_private.connections c on c.id=mm.connection_id and c.calendar_key=mm.calendar_key
   where mm.id=(p_ref->>'_sectionMappingId')::uuid and c.company_id=p_company and c.owner_id=p_owner
    and mm.kind='business' and mm.calendar_override is not null and mm.calendar_override<>'null'::jsonb;
  if not found then raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
  return jsonb_build_object('sourceKey',m.source_key,
   'event',case when m.calendar_override->>'deleted'='true' then null else coalesce(m.calendar_override->'event',m.calendar_override) end,
   'deleted',coalesce((m.calendar_override->>'deleted')::boolean,false),'revision',m.version);
 end if;
 select ev.* into e from snote_schedule_private.events ev where ev.company_id=p_company and ev.owner_id=p_owner
  and ev.id=case when k='cache' then (p_ref->>'_sectionEventId')::uuid else (p_ref->>'id')::uuid end and ev.deleted_at is null;
 if not found then raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
 if k='native' then
  return snote_google_calendar_private.project(e,(p_ref->>'occurrenceStartDate')::date,(p_ref->>'occurrenceEndDate')::date);
 elsif k='exception' then
  select xx.* into x from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id
   and xx.company_id=p_company and xx.owner_id=p_owner and xx.occurrence_id=p_ref->>'occurrenceId' and not xx.cancelled;
  if not found then raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
  v:=snote_google_calendar_private.event_value(e);
  return v||x.payload||jsonb_build_object('id',e.id,'seriesId',e.id,'eventDate',to_char(e.event_date,'YYYY-MM-DD'),
   'endDate',to_char(coalesce(e.end_date,e.event_date),'YYYY-MM-DD'),'recurrence',e.recurrence,'revision',e.revision,
   'occurrenceId',x.occurrence_id,'occurrenceStartDate',to_char(x.actual_start,'YYYY-MM-DD'),
   'occurrenceEndDate',to_char(x.actual_end,'YYYY-MM-DD'),'extended',(v->'extended')||(x.payload->'extended')||
   jsonb_build_object('exception',true,'originalStart',to_char(x.original_date,'YYYY-MM-DD'))||
   case when x.occurrence_id like 'google:%' then jsonb_build_object('source','google','externalRecurrence',true,'googleEventId',substr(x.occurrence_id,8)) else '{}'::jsonb end);
 elsif k='cache' then
  select ii.* into ic from snote_google_calendar_private.instance_cache ii
   join snote_google_calendar_private.connections c on c.id=ii.connection_id and c.calendar_key=ii.calendar_key
   where ii.connection_id=(p_ref->>'_sectionConnectionId')::uuid and ii.calendar_key=(p_ref->>'_sectionCalendarKey')::uuid
    and ii.event_id=e.id and ii.google_event_id=p_ref->>'_sectionGoogleId' and c.company_id=p_company and c.owner_id=p_owner;
  if not found then raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
  v:=snote_google_calendar_private.event_value(e);
  return ic.payload||jsonb_build_object('extended',(ic.payload->'extended')||jsonb_build_object('externalRecurrence',true,
   'masterDetails',(v->'extended')-array['masterStartDate','masterEndDate','masterTime','masterEndTime','masterTitle','masterNotes','masterDetails'],
   'masterTitle',coalesce(v->'extended'->>'title',e.title),'masterNotes',coalesce(v->'extended'->>'notes',e.notes)));
 end if;
 raise exception 'SCHEDULE_INVALID_SECTION' using errcode='22023';
end$$;

create function snote_google_calendar_private.list_section_v1(
 p_company uuid,p_month text,p_section text,p_offset integer default 0,p_expected_live_revision text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 baseline jsonb:=snote_schedule_private.live_status(p_company);snapshot jsonb;confirmed jsonb;
 collection text;all_items jsonb;page jsonb:='[]';item jsonb;amount integer;next_offset integer;
 budget integer:=2;item_bytes integer;item_count integer:=0;actor_role text;
begin
 if p_section is null or p_section not in('calendar','today','upcoming','overdue','businessOverlays')
  or p_offset is null or p_offset<0 then raise exception 'SCHEDULE_INVALID_SECTION' using errcode='22023';end if;
 if p_expected_live_revision is not null and p_expected_live_revision!~'^(0|[1-9][0-9]{0,18})$' then
  raise exception 'SCHEDULE_INVALID_REVISION' using errcode='22023';end if;
 if p_expected_live_revision is not null and p_expected_live_revision is distinct from baseline->>'revision' then
  raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
 snapshot:=snote_google_calendar_private.section_projection(p_company,p_month);
 collection:=case p_section when 'calendar' then 'events' when 'today' then 'todayEvents'
  when 'upcoming' then 'upcomingEvents' when 'overdue' then 'overdueEvents' else 'businessOverlays' end;
 all_items:=snapshot->collection;amount:=jsonb_array_length(all_items);
 if p_offset>amount then raise exception 'SCHEDULE_INVALID_SECTION' using errcode='22023';end if;
 for item in select v from jsonb_array_elements(all_items) with ordinality entries(v,position)
  where position>p_offset order by position limit 256 loop
  item:=snote_google_calendar_private.section_hydrate(p_company,(baseline->>'ownerId')::uuid,item);
  item_bytes:=octet_length(item::text)+case when item_count=0 then 0 else 2 end;
  if budget+item_bytes>524288 then
   if item_count=0 then raise exception 'SCHEDULE_SECTION_ITEM_TOO_LARGE' using errcode='22023';end if;
   exit;
  end if;
  page:=page||jsonb_build_array(item);budget:=budget+item_bytes;item_count:=item_count+1;
 end loop;
 -- A revision change cannot authorize a mixture of two projected calendars.
 confirmed:=snote_schedule_private.live_status(p_company);
 if confirmed->>'revision' is distinct from baseline->>'revision' then
  raise exception 'SCHEDULE_SNAPSHOT_CHANGED' using errcode='40001';end if;
 next_offset:=p_offset+item_count;
 select m.role into actor_role from public.zc_members m where m.company_id=p_company and m.user_id=(baseline->>'ownerId')::uuid and m.active;
 return jsonb_build_object('ok',true,'schemaVersion',1,'companyId',p_company,'ownerId',baseline->'ownerId',
  'actorRole',actor_role,'month',p_month,'today',snapshot->'today',
  'rangeStart',snapshot->'rangeStart','rangeEnd',snapshot->'rangeEnd','section',p_section,
  'liveRevision',baseline->'revision','total',amount,'offset',p_offset,'items',page,
  'nextOffset',case when next_offset<amount then next_offset end,'hasMore',next_offset<amount,
  'counts',snapshot->'counts','dayCounts',snapshot->'dayCounts','instanceState',snapshot->'instanceState');
end$$;

create function public.snote_schedule_section_v1(
 p_expected_company_id uuid,p_month text,p_section text,p_offset integer default 0,p_expected_live_revision text default null
) returns jsonb language sql security invoker set search_path='' as $$
 select snote_google_calendar_private.list_section_v1(p_expected_company_id,p_month,p_section,p_offset,p_expected_live_revision);
$$;

revoke all on function snote_google_calendar_private.section_ref(snote_schedule_private.events,date,date),
 snote_google_calendar_private.section_projection(uuid,text),snote_google_calendar_private.section_hydrate(uuid,uuid,jsonb),
 snote_google_calendar_private.list_section_v1(uuid,text,text,integer,text),
 public.snote_schedule_section_v1(uuid,text,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function snote_google_calendar_private.list_section_v1(uuid,text,text,integer,text),
 public.snote_schedule_section_v1(uuid,text,text,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
