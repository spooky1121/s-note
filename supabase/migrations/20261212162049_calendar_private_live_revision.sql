-- Owner-scoped, content-free calendar invalidations. Existing schedule/Google
-- authority stays in the verified RPCs; no private event table is published.
-- Reviewed provider contracts:
-- https://supabase.com/docs/guides/realtime/authorization
-- https://supabase.com/docs/guides/realtime/broadcast
-- https://supabase.com/docs/guides/database/extensions/pg_net
-- realtime.send is private, and pg_net delivers only after transaction commit.
begin;

create table snote_schedule_private.live_revisions(
 company_id uuid not null references public.zc_companies(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 revision bigint not null check(revision>0),last_xid bigint not null,
 primary key(company_id,owner_id)
);
alter table snote_schedule_private.live_revisions enable row level security;
revoke all on snote_schedule_private.live_revisions from public,anon,authenticated,service_role;

create function snote_schedule_private.live_touch(p_company uuid,p_owner uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r bigint;x bigint:=txid_current();
begin
 if p_company is null or p_owner is null
  or not exists(select 1 from public.zc_companies where id=p_company)
  or not exists(select 1 from auth.users where id=p_owner) then return;end if;
 insert into snote_schedule_private.live_revisions(company_id,owner_id,revision,last_xid)
 values(p_company,p_owner,1,x)
 on conflict(company_id,owner_id) do update set revision=live_revisions.revision+1,last_xid=x
 where live_revisions.last_xid<>x returning revision into r;
 if r is null then return;end if;
 -- A socket wake is an optimization. A failed broadcast must not roll back an
 -- authorized schedule write; the visible revision check repairs a missed wake.
 begin
  perform realtime.send(jsonb_build_object('revision',r::text),'changed',
   'snote:schedule:'||p_company::text||':'||p_owner::text,true);
 exception when others then null;
 end;
end$$;

create function snote_schedule_private.live_status_wake(p_company uuid,p_owner uuid)
returns void language plpgsql security definer set search_path='' as $$
declare marker text:='snote.calendar_status_'||md5(p_company::text||':'||p_owner::text);
begin
 if p_company is null or p_owner is null or current_setting(marker,true)='1' then return;end if;
 perform set_config(marker,'1',true);
 begin
  perform realtime.send('{}'::jsonb,'status','snote:schedule:'||p_company::text||':'||p_owner::text,true);
 exception when others then null;
 end;
end$$;

-- Ignore provider receipts which do not affect the projected event/editor.
create function snote_schedule_private.live_details(p_value jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v jsonb:=p_value;original jsonb;
begin
 if jsonb_typeof(v->'googleOriginal')='object' then
  original:=(v->'googleOriginal')-array['etag','updated','sequence'];
  if original='{}'::jsonb then v:=v-'googleOriginal';else v:=jsonb_set(v,'{googleOriginal}',original);end if;
 end if;
 return v;
end$$;
create function snote_schedule_private.live_payload(p_value jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v jsonb:=p_value;
begin
 if jsonb_typeof(v) is distinct from 'object' then return v;end if;
 v:=v-array['createdAt','updatedAt'];
 if jsonb_typeof(v->'extended')='object' then
  v:=jsonb_set(v,'{extended}',snote_schedule_private.live_details(v->'extended'));
 end if;
 if jsonb_typeof(v->'event')='object' then
  v:=jsonb_set(v,'{event}',snote_schedule_private.live_payload(v->'event'));
 end if;
 return v;
end$$;

create function snote_schedule_private.live_changed()
returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb:=to_jsonb(new);o jsonb:=to_jsonb(old);r jsonb;cid uuid;oid uuid;
begin
 if tg_op='DELETE' then r:=o;else r:=n;end if;
 if tg_table_name='events' then
  if tg_op='UPDATE' and n-'updated_at'=o-'updated_at' then return new;end if;
 elsif tg_table_name='event_details' then
  if tg_op='UPDATE' and n-array['updated_at','details']=o-array['updated_at','details']
   and snote_schedule_private.live_details(n->'details') is not distinct from snote_schedule_private.live_details(o->'details') then return new;end if;
 elsif tg_table_name='schedule_exceptions' then
  if tg_op='UPDATE' and n-array['updated_at','payload']=o-array['updated_at','payload']
   and snote_schedule_private.live_payload(n->'payload') is not distinct from snote_schedule_private.live_payload(o->'payload') then return new;end if;
 elsif tg_table_name='instance_cache' then
  if tg_op='UPDATE' and n-array['updated_at','etag','seen_load','payload']=o-array['updated_at','etag','seen_load','payload']
   and snote_schedule_private.live_payload(n->'payload') is not distinct from snote_schedule_private.live_payload(o->'payload') then return new;end if;
 elsif tg_table_name='instance_ranges' then
  -- Initial pending range creation is already part of its requesting list.
  -- Page receipts/load tokens alone cannot change the UI. A completed refresh
  -- can, however, replace a pending local exception with authoritative instances.
  if tg_op='INSERT' and not new.complete or tg_op='DELETE' and not old.complete then return coalesce(new,old);end if;
  if tg_op='UPDATE' and new.complete is not distinct from old.complete and not(
   new.complete and exists(
    select 1 from snote_google_calendar_private.schedule_exceptions xx
    join snote_google_calendar_private.event_mappings xm on xm.connection_id=new.connection_id
     and xm.calendar_key=new.calendar_key and xm.source_key='exception:'||xx.event_id::text||':'||xx.occurrence_id
    where xx.event_id=new.event_id and xm.local_revision=xx.revision and xm.status<>'pending'
     and xx.original_date between new.range_start and new.range_end
     and old.updated_at<xm.updated_at and new.updated_at>=xm.updated_at
     and not exists(select 1 from snote_google_calendar_private.instance_ranges covered
      where covered.id<>new.id and covered.connection_id=new.connection_id and covered.calendar_key=new.calendar_key
       and covered.event_id=new.event_id and covered.complete
       and xx.original_date between covered.range_start and covered.range_end and covered.updated_at>=xm.updated_at)
   )) then return new;end if;
 elsif tg_table_name='event_mappings' then
  if r->>'kind'<>'business' or (r->'calendar_override' is null or r->'calendar_override'='null'::jsonb)
   and (tg_op<>'UPDATE' or o->'calendar_override' is null or o->'calendar_override'='null'::jsonb) then return coalesce(new,old);end if;
  if tg_op='UPDATE' and n->'connection_id'=o->'connection_id' and n->'calendar_key'=o->'calendar_key'
   and snote_schedule_private.live_payload(n->'calendar_override') is not distinct from snote_schedule_private.live_payload(o->'calendar_override') then return new;end if;
 elsif tg_table_name='connections' then
  -- Metadata gets a separate empty wake. Successful no-op workers can update
  -- the visible status/last-sync badge without invalidating the month rows.
  if tg_op<>'UPDATE' or n-array['tokens_cipher','access_expires_at','credential_version','scopes','updated_at','calendar_attempt','calendar_attempt_started_at','cleanup_token']
   is distinct from o-array['tokens_cipher','access_expires_at','credential_version','scopes','updated_at','calendar_attempt','calendar_attempt_started_at','cleanup_token'] then
   perform snote_schedule_private.live_status_wake((r->>'company_id')::uuid,(r->>'owner_id')::uuid);
  end if;
  -- list_v3 selects its instance/override account by calendar_key. Preferences,
  -- enabled, generation, calendar_id, credentials and worker status do not
  -- change that projection, so they must not cause a full month read.
  if tg_op='UPDATE' and new.calendar_key is not distinct from old.calendar_key then return new;end if;
  if tg_op='INSERT' and new.calendar_key is null or tg_op='DELETE' and old.calendar_key is null then return coalesce(new,old);end if;
 end if;
 if tg_table_name in('instance_cache','instance_ranges','event_mappings') then
  select c.company_id,c.owner_id into cid,oid from snote_google_calendar_private.connections c
   where c.id=(r->>'connection_id')::uuid and c.calendar_key=(r->>'calendar_key')::uuid;
 else cid:=(r->>'company_id')::uuid;oid:=(r->>'owner_id')::uuid;
 end if;
 perform snote_schedule_private.live_touch(cid,oid);
 if tg_op='UPDATE' and tg_table_name in('events','event_details','schedule_exceptions','connections')
  and (n->'company_id' is distinct from o->'company_id' or n->'owner_id' is distinct from o->'owner_id') then
  perform snote_schedule_private.live_touch((o->>'company_id')::uuid,(o->>'owner_id')::uuid);
 end if;
 return coalesce(new,old);
end$$;

create trigger snote_schedule_live_events after insert or update or delete on snote_schedule_private.events
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_details after insert or update or delete on snote_google_calendar_private.event_details
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_exceptions after insert or update or delete on snote_google_calendar_private.schedule_exceptions
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_instances after insert or update or delete on snote_google_calendar_private.instance_cache
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_ranges after insert or update or delete on snote_google_calendar_private.instance_ranges
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_overrides after insert or update or delete on snote_google_calendar_private.event_mappings
 for each row execute function snote_schedule_private.live_changed();
create trigger snote_schedule_live_connections after insert or update or delete on snote_google_calendar_private.connections
 for each row execute function snote_schedule_private.live_changed();

create function snote_schedule_private.live_status(p_company uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);r text;
begin
 select revision::text into r from snote_schedule_private.live_revisions where company_id=p_company and owner_id=a;
 return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',a,'revision',coalesce(r,'0'));
end$$;
create function public.snote_schedule_live_status_v1(p_expected_company_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_schedule_private.live_status(p_expected_company_id);
$$;
create function snote_google_calendar_private.list_live_v3(p_company uuid,p_month text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare baseline jsonb:=snote_schedule_private.live_status(p_company);projection jsonb;
begin
 -- Capture BEFORE projection: a concurrent mutation may conservatively cause
 -- one extra refresh, but must never be swallowed as an initial live baseline.
 projection:=snote_google_calendar_private.list_v3(p_company,p_month);
 return projection||jsonb_build_object('liveRevision',baseline->'revision');
end$$;
create or replace function public.snote_schedule_list_v3(p_expected_company_id uuid,p_month text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_google_calendar_private.list_live_v3(p_expected_company_id,p_month);
$$;

create function snote_schedule_private.live_can_receive(p_topic text)
returns boolean language plpgsql security definer set search_path='' as $$
declare parts text[];cid uuid;oid uuid;
begin
 if p_topic is null or p_topic!~'^snote:schedule:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false;end if;
 parts:=string_to_array(p_topic,':');cid:=parts[3]::uuid;oid:=parts[4]::uuid;
 if oid is distinct from auth.uid() then return false;end if;
 return snote_schedule_private.actor(cid)=oid;
 exception when insufficient_privilege or invalid_text_representation then return false;
end$$;
-- Add only our narrow SELECT policy. Do not alter Supabase-managed schema,
-- table settings, existing policies, grants, or browser publishing privileges.
create policy snote_schedule_live_owner_receive on realtime.messages for select to authenticated
 using(extension='broadcast' and topic=(select realtime.topic())
  and snote_schedule_private.live_can_receive((select realtime.topic())));

-- Existing dispatch() owns Vault lookup and host configuration checks. A
-- transaction can enqueue many rows but schedules at most one HTTP wake; jobs
-- with a future retry/backoff or an active worker lease retain that schedule.
create function snote_google_calendar_private.dispatch_nudge()
returns void language plpgsql security definer set search_path='' as $$
begin
 if current_setting('snote.google_calendar_dispatch_nudged',true)='1' then return;end if;
 perform set_config('snote.google_calendar_dispatch_nudged','1',true);
 begin perform snote_google_calendar_private.dispatch();exception when others then null;end;
end$$;
create or replace function snote_google_calendar_private.enqueue(p_connection uuid,p_reason text default 'sync',p_force boolean default false)
returns void language plpgsql set search_path='' as $$
begin
 if not p_force and not exists(select 1 from snote_google_calendar_private.connections c where c.id=p_connection and c.enabled and c.status in('connected','error','conflict') and snote_google_calendar_private.active_member(c.company_id,c.owner_id)) then return;end if;
 insert into snote_google_calendar_private.sync_queue(connection_id,reason) values(p_connection,p_reason)
 on conflict(connection_id) do update set version=sync_queue.version+1,pending=true,reason=excluded.reason,
  due_at=case when sync_queue.pending and sync_queue.last_error_code is not null and sync_queue.due_at>clock_timestamp() then sync_queue.due_at else least(sync_queue.due_at,clock_timestamp()) end,updated_at=clock_timestamp();
 -- HTTP metadata/OAuth/webhook actions already kick the worker in the runtime.
 -- Only native source writes and list-created instance requests lack that kick.
 -- The worker's own periodic poll must not recursively dispatch another worker.
 if p_reason in('local','business_changed','instances') and exists(select 1 from snote_google_calendar_private.sync_queue q
  where q.connection_id=p_connection and q.pending and q.due_at<=clock_timestamp()
   and (q.leased_until is null or q.leased_until<=clock_timestamp())) then
  perform snote_google_calendar_private.dispatch_nudge();
 end if;
end$$;

-- A source/webhook enqueue can race an already leased worker. The worker's
-- finish acknowledges its claimed version, retaining newer work as pending.
-- Wake that newer due work after lease release; ordinary finishes and retry
-- releases must not spin a second worker or bypass their requested backoff.
create function snote_google_calendar_private.dispatch_released_job()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.lease_token is not null and new.lease_token is null and new.pending and new.reason<>'poll'
  and new.due_at<=clock_timestamp() and new.last_error_code is null
  and new.version<>new.claimed_version then
  perform snote_google_calendar_private.dispatch_nudge();
 end if;
 return new;
end$$;
create trigger snote_google_calendar_released_job after update of lease_token on snote_google_calendar_private.sync_queue
 for each row execute function snote_google_calendar_private.dispatch_released_job();

revoke all on function snote_schedule_private.live_touch(uuid,uuid),snote_schedule_private.live_status_wake(uuid,uuid),snote_schedule_private.live_details(jsonb),
 snote_schedule_private.live_payload(jsonb),snote_schedule_private.live_changed(),snote_schedule_private.live_status(uuid),
 snote_schedule_private.live_can_receive(text),snote_google_calendar_private.list_live_v3(uuid,text),
 snote_google_calendar_private.dispatch_nudge(),snote_google_calendar_private.dispatch_released_job(),public.snote_schedule_live_status_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function snote_schedule_private.live_status(uuid),snote_schedule_private.live_can_receive(text),
 snote_google_calendar_private.list_live_v3(uuid,text),public.snote_schedule_live_status_v1(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
