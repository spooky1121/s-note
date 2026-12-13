-- A JSON null is an absent business override, not a calendar event.
-- Normalize the storage boundary for existing and future worker writes while
-- preserving mapping CAS, versions, real overrides and all source schedules.
begin;

create or replace function snote_google_calendar_private.normalize_calendar_override()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.calendar_override='null'::jsonb then new.calendar_override:=null;end if;
 return new;
end$$;
revoke all on function snote_google_calendar_private.normalize_calendar_override() from public,anon,authenticated,service_role;

drop trigger if exists snote_google_calendar_normalize_override on snote_google_calendar_private.event_mappings;
create trigger snote_google_calendar_normalize_override
 before insert or update of calendar_override on snote_google_calendar_private.event_mappings
 for each row execute function snote_google_calendar_private.normalize_calendar_override();

-- Compatibility repair changes no meaning, version, hashes, Google state or
-- original business data. This is also safe after the incident's one-off repair.
update snote_google_calendar_private.event_mappings set calendar_override=null
 where calendar_override='null'::jsonb;

create or replace function snote_google_calendar_private.list_v3(p_company uuid,p_month text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);base jsonb:=snote_schedule_private.list_events_v2(p_company,p_month);rs date:=(base->>'rangeStart')::date;re date:=(base->>'rangeEnd')::date;today date:=(base->>'today')::date;
 c snote_google_calendar_private.connections;e snote_schedule_private.events;z jsonb;rows jsonb:='[]';k text;arr jsonb;counts jsonb:='{}';daycounts jsonb;overlays jsonb;pending boolean:=false;
begin
 select * into c from snote_google_calendar_private.connections where company_id=p_company and owner_id=a;
 -- The 42-day grid is the bounded materialization boundary. Existing native
 -- recurrence remains anchored/clamped by the old, proven SQL iterator.
 for e in select ev.* from snote_schedule_private.events ev where ev.company_id=p_company and ev.owner_id=a and ev.deleted_at is null loop
  if exists(select 1 from snote_google_calendar_private.event_details d where d.event_id=e.id and d.external_recurrence) then
   if c.id is not null and c.calendar_key is not null then
    insert into snote_google_calendar_private.instance_ranges(connection_id,calendar_key,event_id,google_master_id,range_start,range_end)
    select c.id,c.calendar_key,e.id,m.google_event_id,rs,re from snote_google_calendar_private.event_mappings m where m.connection_id=c.id and m.calendar_key=c.calendar_key and m.event_id=e.id and m.kind='personal' and m.google_event_id is not null on conflict do nothing;
    pending:=pending or exists(select 1 from snote_google_calendar_private.instance_ranges r where r.connection_id=c.id and r.calendar_key=c.calendar_key and r.event_id=e.id and r.range_start=rs and r.range_end=re and not r.complete);
    select coalesce(jsonb_agg(ic.payload||jsonb_build_object('extended',(ic.payload->'extended')||jsonb_build_object('externalRecurrence',true,'masterDetails',(snote_google_calendar_private.event_value(e)->'extended')-array['masterStartDate','masterEndDate','masterTime','masterEndTime','masterTitle','masterNotes','masterDetails'],'masterTitle',coalesce(snote_google_calendar_private.event_value(e)->'extended'->>'title',e.title),'masterNotes',coalesce(snote_google_calendar_private.event_value(e)->'extended'->>'notes',e.notes)))),'[]') into arr from snote_google_calendar_private.instance_cache ic where ic.connection_id=c.id and ic.calendar_key=c.calendar_key and ic.event_id=e.id and ic.actual_start<=greatest(re,today+370) and ic.actual_end>=least(rs,today-370)
    and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx left join snote_google_calendar_private.event_mappings xm on xm.connection_id=c.id and xm.calendar_key=c.calendar_key and xm.source_key='exception:'||e.id::text||':'||xx.occurrence_id where xx.event_id=e.id and (xm.id is null or xm.local_revision<>xx.revision or xm.status='pending' or not exists(select 1 from snote_google_calendar_private.instance_ranges covered where covered.connection_id=c.id and covered.calendar_key=c.calendar_key and covered.event_id=e.id and covered.complete and covered.range_start<=xx.original_date and covered.range_end>=xx.original_date and covered.updated_at>=xm.updated_at)) and (xx.occurrence_id='google:'||ic.google_event_id or xx.original_date=coalesce((ic.original_start->>'date')::date,((ic.original_start->>'dateTime')::timestamptz at time zone 'Asia/Seoul')::date)));
    rows:=rows||arr;
   end if;
  else
   select coalesce(jsonb_agg(snote_google_calendar_private.project(e,o.occurrence_start,o.occurrence_end)),'[]') into arr from (
    select distinct occurrence_start,occurrence_end from (
     select * from snote_schedule_private.occurrences(e,rs,re)
     union all select * from snote_schedule_private.occurrences(e,today,today)
     union all (select * from snote_schedule_private.occurrences(e,today+1,today+370) oo where oo.occurrence_start>today and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(oo.occurrence_start,'YYYY-MM-DD')) order by occurrence_start limit 1)
     union all (select * from snote_schedule_private.occurrences(e,today-370,today-1) oo where oo.occurrence_end<today and not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(oo.occurrence_start,'YYYY-MM-DD')) order by occurrence_start desc limit 1)
     union all select e.event_date,coalesce(e.end_date,e.event_date) where e.recurrence='none'
    ) all_native where not exists(select 1 from snote_google_calendar_private.schedule_exceptions xx where xx.event_id=e.id and xx.occurrence_id=e.id::text||'@'||to_char(all_native.occurrence_start,'YYYY-MM-DD'))
   )o;rows:=rows||arr;
  end if;
  for z in select snote_google_calendar_private.event_value(e)||x.payload||jsonb_build_object('id',e.id,'seriesId',e.id,'eventDate',to_char(e.event_date,'YYYY-MM-DD'),'endDate',to_char(coalesce(e.end_date,e.event_date),'YYYY-MM-DD'),'recurrence',e.recurrence,'revision',e.revision,'occurrenceId',x.occurrence_id,'occurrenceStartDate',to_char(x.actual_start,'YYYY-MM-DD'),'occurrenceEndDate',to_char(x.actual_end,'YYYY-MM-DD'),'extended',(snote_google_calendar_private.event_value(e)->'extended')||(x.payload->'extended')||jsonb_build_object('exception',true,'originalStart',to_char(x.original_date,'YYYY-MM-DD'))||case when x.occurrence_id like 'google:%' then jsonb_build_object('source','google','externalRecurrence',true,'googleEventId',substr(x.occurrence_id,8)) else '{}'::jsonb end) from snote_google_calendar_private.schedule_exceptions x left join snote_google_calendar_private.event_mappings xm on xm.connection_id=c.id and xm.calendar_key=c.calendar_key and xm.source_key='exception:'||e.id::text||':'||x.occurrence_id where x.event_id=e.id and not x.cancelled and (not exists(select 1 from snote_google_calendar_private.event_details dd where dd.event_id=e.id and dd.external_recurrence) or xm.id is null or xm.local_revision<>x.revision or xm.status='pending' or not exists(select 1 from snote_google_calendar_private.instance_ranges covered where covered.connection_id=c.id and covered.calendar_key=c.calendar_key and covered.event_id=e.id and covered.complete and covered.range_start<=x.original_date and covered.range_end>=x.original_date and covered.updated_at>=xm.updated_at)) and x.actual_start<=greatest(re,today+370) and x.actual_end>=least(rs,today-370) loop rows:=rows||jsonb_build_array(z);end loop;
 end loop;
 if pending then perform snote_google_calendar_private.enqueue(c.id,'instances');end if;
 for k in select unnest(array['events','todayEvents','upcomingEvents','overdueEvents']) loop
  select coalesce(jsonb_agg(v order by v->>'occurrenceStartDate',v->>'time',v->>'id'),'[]') into arr from (
   select v,row_number() over(partition by v->>'id' order by case when k='overdueEvents' then -((v->>'occurrenceStartDate')::date-date'2000-01-01') else ((v->>'occurrenceStartDate')::date-date'2000-01-01') end) rn from jsonb_array_elements(rows) v where case k when 'events' then (v->>'occurrenceStartDate')::date<=re and (v->>'occurrenceEndDate')::date>=rs when 'todayEvents' then (v->>'occurrenceStartDate')::date<=today and (v->>'occurrenceEndDate')::date>=today when 'upcomingEvents' then (v->>'occurrenceStartDate')::date>today and not(v->>'completed')::boolean else (v->>'occurrenceEndDate')::date<today and not(v->>'completed')::boolean end
  )t where k in('events','todayEvents') or rn=1;
  counts:=counts||jsonb_build_object(case k when 'events' then 'calendar' when 'todayEvents' then 'today' when 'upcomingEvents' then 'upcoming' else 'overdue' end,jsonb_array_length(arr));
  select coalesce(jsonb_agg(v order by ord),'[]') into arr from jsonb_array_elements(arr) with ordinality vv(v,ord) where ord<=case when k='events' then 500 else 50 end;
  base:=jsonb_set(base,array[k],arr);
 end loop;
 select coalesce(jsonb_object_agg(to_char(d,'YYYY-MM-DD'),(select count(*) from jsonb_array_elements(rows)v where (v->>'occurrenceStartDate')::date<=d::date and (v->>'occurrenceEndDate')::date>=d::date)),'{}') into daycounts from generate_series(rs::timestamp,re::timestamp,interval'1 day')d;
 select coalesce(jsonb_agg(jsonb_build_object('sourceKey',m.source_key,'event',case when m.calendar_override->>'deleted'='true' then null else coalesce(m.calendar_override->'event',m.calendar_override) end,'deleted',coalesce((m.calendar_override->>'deleted')::boolean,false),'revision',m.version)),'[]') into overlays from snote_google_calendar_private.event_mappings m where m.connection_id=c.id and m.calendar_key=c.calendar_key and m.kind='business' and m.calendar_override is not null and m.calendar_override<>'null'::jsonb;
 return base||jsonb_build_object('schemaVersion',3,'counts',counts,'truncated',jsonb_build_object('calendar',(counts->>'calendar')::integer>500,'today',(counts->>'today')::integer>50,'upcoming',(counts->>'upcoming')::integer>50,'overdue',(counts->>'overdue')::integer>50),'dayCounts',daycounts,'businessOverlays',overlays,'instanceState',jsonb_build_object('pending',pending,'rangeStart',base->'rangeStart','rangeEnd',base->'rangeEnd'));
end$$;

notify pgrst,'reload schema';
commit;
