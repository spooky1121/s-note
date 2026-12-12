-- Additive, private Google Calendar bridge. No existing schedule or business
-- record is removed, backfilled, re-owned, or sent to an external provider.
begin;
create schema if not exists snote_google_calendar_private;
revoke all on schema snote_google_calendar_private from public,anon,authenticated,service_role;

create table if not exists snote_google_calendar_private.connections(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references public.zc_companies(id),owner_id uuid not null references auth.users(id) on delete cascade,
 generation bigint not null default 0 check(generation>=0),revision integer not null default 1 check(revision>0),credential_version bigint not null default 0 check(credential_version>=0),
 google_sub text,google_email text,calendar_key uuid,calendar_id text,calendar_name text not null default 'S-NOTE 업무 일정',
 status text not null default 'disconnected' check(status in('disconnected','connected','paused','reauth_required','error','conflict','calendar_uncertain')),
 enabled boolean not null default false,mode text not null default 'bidirectional' check(mode in('bidirectional','to_google','from_google')),
 topics text[] not null default array['personal','car_purchase','car_contract','car_sale','customer_handover']::text[],include_notes boolean not null default false,include_location boolean not null default false,
 tokens_cipher jsonb,access_expires_at timestamptz,scopes text[] not null default '{}',last_sync_at timestamptz,last_error_code text,
 pending_calendar_id text,calendar_attempt uuid,calendar_attempt_started_at timestamptz,cleanup_token uuid,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),unique(company_id,owner_id),
 check(google_sub is null or char_length(google_sub) between 1 and 255),check(google_email is null or char_length(google_email)<=320),
 check(calendar_id is null or char_length(calendar_id) between 1 and 1024),check(topics<@array['personal','car_purchase','car_contract','car_sale','customer_handover']::text[])
);
create table if not exists snote_google_calendar_private.account_calendars(
 connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,google_sub text not null,calendar_key uuid not null default gen_random_uuid(),
 calendar_id text,calendar_name text not null default 'S-NOTE 업무 일정',calendar_attempt uuid,calendar_uncertain boolean not null default false,pending_calendar_id text,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 primary key(connection_id,google_sub),unique(connection_id,calendar_key),unique(calendar_key),check(char_length(google_sub) between 1 and 255)
);
create unique index if not exists google_calendar_account_id_unique on snote_google_calendar_private.account_calendars(calendar_id) where calendar_id is not null;
create table if not exists snote_google_calendar_private.oauth_states(
 state_hash text primary key check(state_hash~'^[0-9a-f]{64}$'),connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,
 company_id uuid not null,owner_id uuid not null,session_id uuid not null,expected_generation bigint not null,expected_revision integer not null,
 browser_hash text not null check(browser_hash~'^[0-9a-f]{64}$'),nonce_hash text not null check(nonce_hash~'^[0-9a-f]{64}$'),pkce_cipher jsonb not null,redirect_uri text not null,
 expires_at timestamptz not null,consumed_at timestamptz,completion_token uuid,completed_at timestamptz,error_code text,target_sub text,target_calendar_key uuid,target_generation bigint,created_at timestamptz not null default clock_timestamp()
);
create index if not exists google_calendar_oauth_expiry_idx on snote_google_calendar_private.oauth_states(expires_at);
create index if not exists google_calendar_oauth_owner_idx on snote_google_calendar_private.oauth_states(company_id,owner_id,created_at);
create table if not exists snote_google_calendar_private.event_details(
 event_id uuid primary key references snote_schedule_private.events(id) on delete cascade,company_id uuid not null,owner_id uuid not null,
 details jsonb not null default '{}',external_recurrence boolean not null default false,origin text not null default 'snote' check(origin in('snote','google')),
 updated_at timestamptz not null default clock_timestamp(),check(jsonb_typeof(details)='object' and octet_length(details::text)<=131072)
);
create index if not exists google_calendar_details_owner_idx on snote_google_calendar_private.event_details(company_id,owner_id);
create table if not exists snote_google_calendar_private.schedule_exceptions(
 event_id uuid not null references snote_schedule_private.events(id) on delete cascade,occurrence_id text not null,company_id uuid not null,owner_id uuid not null,
 original_date date,actual_start date,actual_end date,payload jsonb,cancelled boolean not null default false,revision integer not null check(revision>0),updated_at timestamptz not null default clock_timestamp(),
 primary key(event_id,occurrence_id),check(char_length(occurrence_id) between 1 and 1200),check(payload is null or octet_length(payload::text)<=131072)
);
create index if not exists google_calendar_exceptions_owner_dates on snote_google_calendar_private.schedule_exceptions(company_id,owner_id,actual_start,actual_end);
create table if not exists snote_google_calendar_private.event_mappings(
 id uuid primary key default gen_random_uuid(),connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,calendar_key uuid not null,
 generation bigint not null,source_key text not null,kind text not null check(kind in('personal','business','exception')),event_id uuid references snote_schedule_private.events(id),google_event_id text,
 version integer not null default 1 check(version>0),etag text,google_updated timestamptz,local_revision integer not null default 0,local_hash text,google_hash text,synced_hash text,
 status text not null default 'synced' check(status in('synced','deleted','conflict','pending')),remote_snapshot jsonb,calendar_override jsonb,conflict_resolution text,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 foreign key(connection_id,calendar_key) references snote_google_calendar_private.account_calendars(connection_id,calendar_key),unique(connection_id,calendar_key,source_key),
 check(char_length(source_key) between 1 and 1200),check(google_event_id is null or char_length(google_event_id) between 1 and 1024),
 check(remote_snapshot is null or octet_length(remote_snapshot::text)<=131072),check(calendar_override is null or octet_length(calendar_override::text)<=131072)
);
create unique index if not exists google_calendar_mapping_google_id on snote_google_calendar_private.event_mappings(connection_id,calendar_key,google_event_id) where google_event_id is not null;
create index if not exists google_calendar_mapping_event_idx on snote_google_calendar_private.event_mappings(event_id);
-- Provenance belongs to this mapping, not merely the schedule: a mirror from
-- account A can also be exported to account B without becoming B's mirror.
alter table snote_google_calendar_private.event_mappings add column if not exists imported_from_google boolean not null default false;
alter table snote_google_calendar_private.event_mappings add column if not exists seen_snapshot uuid;
create table if not exists snote_google_calendar_private.sync_state(
 connection_id uuid primary key references snote_google_calendar_private.connections(id) on delete cascade,sync_token text,page_token text,full_resync boolean not null default true,
 last_pull_at timestamptz,last_watch_at timestamptz,next_poll_at timestamptz not null default clock_timestamp(),check(sync_token is null or octet_length(sync_token)<=32768),check(page_token is null or octet_length(page_token)<=32768)
);
alter table snote_google_calendar_private.sync_state add column if not exists snapshot_id uuid;
alter table snote_google_calendar_private.sync_state add column if not exists snapshot_calendar_key uuid;
alter table snote_google_calendar_private.sync_state add column if not exists snapshot_generation bigint;
create table if not exists snote_google_calendar_private.sync_queue(
 connection_id uuid primary key references snote_google_calendar_private.connections(id) on delete cascade,version bigint not null default 1,pending boolean not null default true,reason text not null default 'sync',
 due_at timestamptz not null default clock_timestamp(),attempts integer not null default 0,lease_token uuid,leased_until timestamptz,claimed_version bigint,claimed_revision integer,last_error_code text,
 updated_at timestamptz not null default clock_timestamp(),check(version>0 and attempts>=0)
);
create index if not exists google_calendar_queue_due_idx on snote_google_calendar_private.sync_queue(due_at,connection_id) where pending;
create table if not exists snote_google_calendar_private.sync_logs(
 id bigint generated always as identity primary key,connection_id uuid references snote_google_calendar_private.connections(id) on delete cascade,generation bigint,phase text not null,error_code text,item_count integer,
 created_at timestamptz not null default clock_timestamp(),check(phase~'^[a-z_]{1,40}$'),check(error_code is null or error_code~'^[A-Z0-9_]{1,80}$'),check(item_count is null or item_count>=0)
);
create index if not exists google_calendar_logs_connection_time on snote_google_calendar_private.sync_logs(connection_id,created_at desc);
create table if not exists snote_google_calendar_private.webhook_channels(
 channel_id uuid primary key,connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,generation bigint not null,token_hash text not null check(token_hash~'^[0-9a-f]{64}$'),
 resource_id text,resource_uri text,expires_at timestamptz not null,active boolean not null default false,last_message numeric(40) not null default 0,created_at timestamptz not null default clock_timestamp(),
 check(resource_id is null or char_length(resource_id) between 1 and 1024)
);
create index if not exists google_calendar_channels_expiry_idx on snote_google_calendar_private.webhook_channels(connection_id,expires_at) where active;
create table if not exists snote_google_calendar_private.instance_ranges(
 id uuid primary key default gen_random_uuid(),connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,calendar_key uuid not null,event_id uuid not null references snote_schedule_private.events(id) on delete cascade,
 google_master_id text not null,range_start date not null,range_end date not null,complete boolean not null default false,page_token text,load_token uuid not null default gen_random_uuid(),master_etag text,updated_at timestamptz not null default clock_timestamp(),
 unique(connection_id,calendar_key,event_id,range_start,range_end),check(range_end>=range_start and range_end-range_start<=400),foreign key(connection_id,calendar_key) references snote_google_calendar_private.account_calendars(connection_id,calendar_key)
);
create table if not exists snote_google_calendar_private.instance_cache(
 connection_id uuid not null references snote_google_calendar_private.connections(id) on delete cascade,calendar_key uuid not null,event_id uuid not null references snote_schedule_private.events(id) on delete cascade,
 google_event_id text not null,etag text,payload jsonb not null,original_start jsonb,actual_start date not null,actual_end date not null,seen_load uuid not null,updated_at timestamptz not null default clock_timestamp(),
 primary key(connection_id,calendar_key,google_event_id),foreign key(connection_id,calendar_key) references snote_google_calendar_private.account_calendars(connection_id,calendar_key),
 check(actual_end>=actual_start),check(octet_length(payload::text)<=131072)
);
create index if not exists google_calendar_instances_range_idx on snote_google_calendar_private.instance_cache(connection_id,calendar_key,actual_start,actual_end);

do $rls$ declare t record;begin
 for t in select tablename from pg_tables where schemaname='snote_google_calendar_private' loop
  execute format('alter table snote_google_calendar_private.%I enable row level security',t.tablename);
  execute format('revoke all on table snote_google_calendar_private.%I from public,anon,authenticated,service_role',t.tablename);
 end loop;
end $rls$;
revoke all on all sequences in schema snote_google_calendar_private from public,anon,authenticated,service_role;

create or replace function snote_google_calendar_private.active_member(p_company uuid,p_owner uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.zc_members m join auth.users u on u.id=m.user_id join public.zc_companies c on c.id=m.company_id
 where m.company_id=p_company and m.user_id=p_owner and m.active and m.role in('admin','dealer','accountant') and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=clock_timestamp()) and not exists(select 1 from snote_operator_private.account_state a where a.user_id=u.id and a.archived)
 and not exists(select 1 from snote_operator_private.company_state a where a.company_id=m.company_id and a.archived) and not exists(select 1 from snote_operator_private.operators a where a.user_id=u.id));
$$;
create or replace function snote_google_calendar_private.service_actor()
returns void language plpgsql set search_path='' as $$begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'GCAL_SERVER_ONLY' using errcode='42501';end if;
end$$;

create or replace function snote_google_calendar_private.user_api(p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);c snote_google_calendar_private.connections;m snote_google_calendar_private.event_mappings;items jsonb;r integer;t text;begin
 if jsonb_typeof(coalesce(p_payload,'{}'))<>'object' or octet_length(p_payload::text)>16384 then raise exception 'GCAL_INVALID_PAYLOAD' using errcode='22023';end if;
 select * into c from snote_google_calendar_private.connections where company_id=p_company and owner_id=a for update;
 if p_action not in('status','conflicts') and c.id is null then raise exception 'GCAL_NOT_CONNECTED' using errcode='22023';end if;
 if p_action='preferences' then
  if c.revision is distinct from (p_payload->>'expectedRevision')::integer then raise exception 'GCAL_CONFLICT' using errcode='40001';end if;
  if p_payload->>'mode' not in('bidirectional','to_google','from_google') or jsonb_typeof(p_payload->'enabled')<>'boolean' or jsonb_typeof(p_payload->'topics')<>'array' or jsonb_typeof(p_payload->'includeNotes')<>'boolean' or jsonb_typeof(p_payload->'includeLocation')<>'boolean' then raise exception 'GCAL_INVALID_PREFERENCES' using errcode='22023';end if;
  -- A feed consumed while imports were disabled cannot prove that previously
  -- ignored Google events do not exist. Re-read it when imports become enabled.
  if p_payload->>'mode'<>'to_google' and (p_payload->'topics')?'personal' and (c.mode='to_google' or not ('personal'=any(c.topics))) then
   update snote_google_calendar_private.sync_state set sync_token=null,page_token=null,full_resync=true,snapshot_id=null,snapshot_calendar_key=null,snapshot_generation=null where connection_id=c.id;
  end if;
  update snote_google_calendar_private.connections set mode=p_payload->>'mode',enabled=(p_payload->>'enabled')::boolean,topics=array(select jsonb_array_elements_text(p_payload->'topics')),include_notes=(p_payload->>'includeNotes')::boolean,include_location=(p_payload->>'includeLocation')::boolean,revision=revision+1,updated_at=clock_timestamp(),status=case when tokens_cipher is null then 'disconnected' when (p_payload->>'enabled')::boolean then 'connected' else 'paused' end where id=c.id returning * into c;
  update snote_google_calendar_private.sync_queue set lease_token=null,leased_until=null where connection_id=c.id;
  update snote_google_calendar_private.event_mappings set status='pending' where connection_id=c.id and calendar_key=c.calendar_key and status<>'conflict';perform snote_google_calendar_private.enqueue(c.id,'preferences');
 elsif p_action='enqueue' then
  perform snote_google_calendar_private.enqueue(c.id,'manual');
  if p_payload?'month' then perform snote_google_calendar_private.list_v3(p_company,p_payload->>'month');end if;
 elsif p_action='disconnect' then
  if c.revision is distinct from (p_payload->>'expectedRevision')::integer then raise exception 'GCAL_CONFLICT' using errcode='40001';end if;
  update snote_google_calendar_private.connections set enabled=false,status='disconnected',revision=revision+1,cleanup_token=gen_random_uuid(),updated_at=clock_timestamp() where id=c.id returning * into c;
  update snote_google_calendar_private.sync_queue set pending=false,lease_token=null,leased_until=null where connection_id=c.id;
  delete from snote_google_calendar_private.oauth_states where connection_id=c.id;
  update snote_google_calendar_private.webhook_channels set active=false where connection_id=c.id;
 elsif p_action='resolve_conflict' then
  select * into m from snote_google_calendar_private.event_mappings where id=(p_payload->>'mappingId')::uuid and connection_id=c.id and calendar_key=c.calendar_key for update;
  if not found or m.status<>'conflict' or m.version is distinct from (p_payload->>'expectedVersion')::integer or p_payload->>'resolution' not in('local','google') then raise exception 'GCAL_CONFLICT' using errcode='40001';end if;
  update snote_google_calendar_private.event_mappings set conflict_resolution=p_payload->>'resolution',status='pending',local_revision=case when kind='personal' then coalesce((select revision from snote_schedule_private.events where id=m.event_id and company_id=p_company and owner_id=a),local_revision) when kind='exception' then coalesce((select revision from snote_google_calendar_private.schedule_exceptions where event_id=m.event_id and 'exception:'||event_id::text||':'||occurrence_id=m.source_key),local_revision) else local_revision end,version=version+1,updated_at=clock_timestamp() where id=m.id;
  perform snote_google_calendar_private.enqueue(c.id,'conflict_resolution');
 elsif p_action not in('status','conflicts') then raise exception 'GCAL_UNKNOWN_ACTION' using errcode='22023';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'mappingId',x.id,'version',x.version,'sourceKey',x.source_key,'title',coalesce(e.title,'업무 일정'),'localRevision',e.revision,'googleEtag',x.etag,'localUpdatedAt',e.updated_at,'googleUpdatedAt',x.google_updated)),'[]') into items from (select * from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and status='conflict' order by updated_at,id limit 100) x left join snote_schedule_private.events e on e.id=x.event_id;
 if p_action='conflicts' then return jsonb_build_object('companyId',p_company,'ownerId',a,'actorRole',(select role from public.zc_members where company_id=p_company and user_id=a and active),'items',items,'conflictCount',(select count(*) from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and status='conflict'));end if;
 return jsonb_build_object('companyId',p_company,'ownerId',a,'actorRole',(select role from public.zc_members where company_id=p_company and user_id=a and active),'conflictCount',(select count(*) from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and status='conflict'),'connection',case when c.id is null then null else snote_google_calendar_private.connection_value(c) end,'conflicts',items,'pendingRanges',coalesce((select jsonb_agg(jsonb_build_object('rangeStart',to_char(x.range_start,'YYYY-MM-DD'),'rangeEnd',to_char(x.range_end,'YYYY-MM-DD'))) from (select * from snote_google_calendar_private.instance_ranges where connection_id=c.id and calendar_key=c.calendar_key and not complete order by updated_at limit 12) x),'[]'));
end$$;
create or replace function snote_google_calendar_private.valid_cipher(p_value jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_value is not null and jsonb_typeof(p_value)='object' and p_value->'v'='1'::jsonb and p_value-array['v','iv','ciphertext']='{}'::jsonb and jsonb_typeof(p_value->'iv')='string' and jsonb_typeof(p_value->'ciphertext')='string'
 and octet_length(p_value::text)<=32768 and length(p_value->>'iv') between 12 and 64 and length(p_value->>'ciphertext') between 16 and 32000,false);
$$;
create or replace function snote_google_calendar_private.enqueue(p_connection uuid,p_reason text default 'sync',p_force boolean default false)
returns void language plpgsql set search_path='' as $$begin
 if not p_force and not exists(select 1 from snote_google_calendar_private.connections c where c.id=p_connection and c.enabled and c.status in('connected','error','conflict') and snote_google_calendar_private.active_member(c.company_id,c.owner_id)) then return;end if;
 insert into snote_google_calendar_private.sync_queue(connection_id,reason) values(p_connection,p_reason)
 on conflict(connection_id) do update set version=sync_queue.version+1,pending=true,reason=excluded.reason,due_at=case when sync_queue.pending and sync_queue.last_error_code is not null and sync_queue.due_at>clock_timestamp() then sync_queue.due_at else least(sync_queue.due_at,clock_timestamp()) end,updated_at=clock_timestamp();
end$$;
create or replace function snote_google_calendar_private.connection_value(p_row snote_google_calendar_private.connections,p_private boolean default false)
returns jsonb language plpgsql set search_path='' as $$declare s snote_google_calendar_private.sync_state;w snote_google_calendar_private.webhook_channels;v jsonb;begin
 select * into s from snote_google_calendar_private.sync_state where connection_id=p_row.id;
 select * into w from snote_google_calendar_private.webhook_channels where connection_id=p_row.id and generation=p_row.generation and active order by expires_at desc limit 1;
 v:=jsonb_build_object('id',p_row.id,'companyId',p_row.company_id,'ownerId',p_row.owner_id,'generation',p_row.generation,'revision',p_row.revision,'googleEmail',p_row.google_email,'calendarKey',p_row.calendar_key,
 'calendarId',p_row.calendar_id,'calendarName',p_row.calendar_name,'status',p_row.status,'enabled',p_row.enabled,'mode',p_row.mode,'topics',to_jsonb(p_row.topics),'includeNotes',p_row.include_notes,'includeLocation',p_row.include_location,
 'lastSyncAt',p_row.last_sync_at,'lastErrorCode',p_row.last_error_code,'pendingCount',(select count(*) from snote_google_calendar_private.sync_queue q where q.connection_id=p_row.id and q.pending),'pendingCalendarId',p_row.pending_calendar_id);
 if p_private then v:=v||jsonb_build_object('googleSub',p_row.google_sub,'credentialVersion',p_row.credential_version,'tokensCipher',p_row.tokens_cipher,'accessExpiresAt',p_row.access_expires_at,'scopes',to_jsonb(p_row.scopes),
 'syncToken',s.sync_token,'pageToken',s.page_token,'fullResync',coalesce(s.full_resync,true),'watch',case when w.channel_id is null then null else jsonb_build_object('channelId',w.channel_id,'resourceId',w.resource_id,'expiresAt',w.expires_at) end);end if;
 return v;
end$$;
create or replace function snote_google_calendar_private.mapping_value(p_row snote_google_calendar_private.event_mappings)
returns jsonb language sql set search_path='' as $$select jsonb_build_object('id',p_row.id,'version',p_row.version,'sourceKey',p_row.source_key,'kind',p_row.kind,'eventId',p_row.event_id,'googleEventId',p_row.google_event_id,'etag',p_row.etag,
 'googleUpdated',p_row.google_updated,'localRevision',p_row.local_revision,'localHash',p_row.local_hash,'googleHash',p_row.google_hash,'syncedHash',p_row.synced_hash,'status',p_row.status,'remoteSnapshot',p_row.remote_snapshot,'calendarOverride',p_row.calendar_override,'resolution',p_row.conflict_resolution);$$;
create or replace function snote_google_calendar_private.lease(p_id uuid,p_generation bigint,p_token uuid)
returns snote_google_calendar_private.connections language plpgsql set search_path='' as $$declare c snote_google_calendar_private.connections;q snote_google_calendar_private.sync_queue;begin
 select * into c from snote_google_calendar_private.connections where id=p_id for update;
 if p_id is null or p_token is null or p_generation is null or not found or c.generation is distinct from p_generation or not snote_google_calendar_private.active_member(c.company_id,c.owner_id) then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='42501';end if;
 select * into q from snote_google_calendar_private.sync_queue where connection_id=p_id;
 if not found or q.lease_token is null or q.lease_token is distinct from p_token or q.leased_until is null or q.leased_until<=clock_timestamp() or q.claimed_revision is distinct from c.revision then raise exception 'GCAL_LEASE_CHANGED' using errcode='40001';end if;
 return c;
end$$;

create or replace function snote_google_calendar_private.extended(p_value jsonb,p_existing jsonb default '{}',p_trusted boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare v jsonb:=coalesce(p_existing,'{}'::jsonb);k text;r jsonb;item jsonb;method text;minutes integer;
 immutable text[]:=array['source','googleEventId','googleRecurringEventId','originalStart','originalStartTime','googleOriginal','masterStartDate','masterEndDate','masterTime','masterEndTime','masterTitle','masterNotes','masterDetails','exception','calendarOnly','readOnly'];
begin
 if p_value is null then p_value:='{}';end if;
 if jsonb_typeof(p_value)<>'object' or octet_length(p_value::text)>131072 then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_value) loop
  if k not in('version','source','endTime','timeZone','displayTimeZone','sourceTimeZone','location','reminders','color','recurrenceRules','externalRecurrence','googleEventId','googleRecurringEventId','originalStart','originalStartTime','calendarOnly','readOnly','title','notes','startDateTime','endDateTime','allDay','endTimeUnspecified','inferredEnd','googleOriginal','masterStartDate','masterEndDate','masterTime','masterEndTime','masterTitle','masterNotes','masterDetails','exception') then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
  if not p_trusted and k=any(immutable) and p_value->k is distinct from p_existing->k then raise exception 'SCHEDULE_READ_ONLY_METADATA' using errcode='22023';end if;
 end loop;
 v:=jsonb_build_object('version',1,'source','snote','endTime',null,'timeZone','Asia/Seoul','location','','reminders',jsonb_build_object('useDefault',false,'overrides','[]'::jsonb),'color',null,'recurrenceRules','[]'::jsonb,'externalRecurrence',false)||v||p_value;
 if v->>'version' is distinct from '1' or jsonb_typeof(v->'source') is distinct from 'string' or v->>'source' not in('snote','google','business') or jsonb_typeof(v->'timeZone')<>'string' or char_length(v->>'timeZone')>100 or not exists(select 1 from pg_timezone_names where name=v->>'timeZone')
 or jsonb_typeof(v->'location')<>'string' or char_length(v->>'location')>2048 or regexp_replace(v->>'location',E'[\t\n\r]','','g')~'[[:cntrl:]]'
 or jsonb_typeof(v->'endTime') not in('null','string') or jsonb_typeof(v->'color') not in('null','string') or (v->>'endTime' is not null and (v->>'endTime')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') or (v->>'color' is not null and (v->>'color')!~'^([1-9]|10|11)$')
 or jsonb_typeof(v->'externalRecurrence')<>'boolean' or jsonb_typeof(v->'recurrenceRules')<>'array' or jsonb_array_length(v->'recurrenceRules')>100 or octet_length((v->'recurrenceRules')::text)>65536 then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
 for item in select value from jsonb_array_elements(v->'recurrenceRules') loop if jsonb_typeof(item)<>'string' or char_length(item#>>'{}')>8192 or (item#>>'{}')~'[[:cntrl:]]' then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;end loop;
 if v?'title' and (jsonb_typeof(v->'title')<>'string' or char_length(v->>'title')>8192) or v?'notes' and (jsonb_typeof(v->'notes')<>'string' or char_length(v->>'notes')>65536) then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
 for k in select unnest(array['startDateTime','endDateTime']) loop if v->>k is not null then begin if jsonb_typeof(v->k)<>'string' or (v->>k)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$' or not isfinite((v->>k)::timestamptz) then raise exception 'invalid';end if;exception when others then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end;end if;end loop;
 for k in select unnest(array['allDay','endTimeUnspecified','inferredEnd','calendarOnly','readOnly','exception']) loop if v?k and jsonb_typeof(v->k)<>'boolean' then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;end loop;
 for k in select unnest(array['displayTimeZone','sourceTimeZone']) loop if v->>k is not null and (char_length(v->>k)>100 or not exists(select 1 from pg_timezone_names where name=v->>k)) then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;end loop;
 if v?'googleOriginal' then
  if jsonb_typeof(v->'googleOriginal')<>'object' then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
  for k in select jsonb_object_keys(v->'googleOriginal') loop if k not in('id','iCalUID','status','summary','description','location','start','end','recurrence','recurringEventId','originalStartTime','reminders','colorId','etag','updated','sequence','endTimeUnspecified') then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;end loop;
 end if;
 r:=v->'reminders';if jsonb_typeof(r)='array' then r:=jsonb_build_object('useDefault',false,'overrides',r);end if;
 if jsonb_typeof(r)='object' and not(r?'overrides') then r:=r||jsonb_build_object('overrides','[]'::jsonb);end if;
 if jsonb_typeof(r)<>'object' or jsonb_typeof(r->'useDefault') is distinct from 'boolean' or jsonb_typeof(r->'overrides')<>'array' or jsonb_array_length(r->'overrides')>5 then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
 for item in select value from jsonb_array_elements(r->'overrides') loop
  if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'method') is distinct from 'string' or item->>'method' not in('popup','email') or jsonb_typeof(item->'minutes') is distinct from 'number' then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
  begin minutes:=(item->>'minutes')::integer;exception when others then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end;
  if minutes<0 or minutes>40320 or (item->>'minutes')::numeric<>minutes then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;
 end loop;
 v:=jsonb_set(v,'{reminders}',r);if octet_length(v::text)>131072 then raise exception 'SCHEDULE_INVALID_EXTENDED' using errcode='22023';end if;return v;
end$$;
create or replace function snote_google_calendar_private.event_value(p_row snote_schedule_private.events)
returns jsonb language plpgsql set search_path='' as $$declare d jsonb;begin
 select details into d from snote_google_calendar_private.event_details where event_id=p_row.id and company_id=p_row.company_id and owner_id=p_row.owner_id;
 d:=snote_google_calendar_private.extended(coalesce(d,'{}'),'{}',true)||jsonb_build_object('masterStartDate',to_char(p_row.event_date,'YYYY-MM-DD'),'masterEndDate',to_char(coalesce(p_row.end_date,p_row.event_date),'YYYY-MM-DD'),'masterTime',case when p_row.event_time is null then null else to_char(p_row.event_time,'HH24:MI') end,'masterEndTime',d->'endTime','masterTitle',coalesce(d->>'title',p_row.title),'masterNotes',coalesce(d->>'notes',p_row.notes),'masterDetails',snote_google_calendar_private.extended(coalesce(d,'{}'),'{}',true)-array['masterStartDate','masterEndDate','masterTime','masterEndTime','masterTitle','masterNotes','masterDetails']);
 return snote_schedule_private.event_value(p_row)||jsonb_build_object('extended',d);
end$$;

create or replace function snote_google_calendar_private.schedule_changed()
returns trigger language plpgsql security definer set search_path='' as $$declare c record;r record;begin
 if tg_op='DELETE' then r:=old;else r:=new;end if;
 if current_setting('snote.google_calendar_import',true)='1' then return coalesce(new,old);end if;
 for c in select id from snote_google_calendar_private.connections where company_id=r.company_id and owner_id=r.owner_id and enabled and mode in('bidirectional','to_google') and 'personal'=any(topics) loop perform snote_google_calendar_private.enqueue(c.id,'local');end loop;
 return coalesce(new,old);
end$$;
drop trigger if exists snote_google_calendar_schedule_outbox on snote_schedule_private.events;
create trigger snote_google_calendar_schedule_outbox after insert or update or delete on snote_schedule_private.events for each row execute function snote_google_calendar_private.schedule_changed();

-- Old clients may keep reading a rich series, but cannot silently flatten it.
create or replace function snote_google_calendar_private.guard_legacy_write()
returns trigger language plpgsql security definer set search_path='' as $$begin
 if current_setting('snote.google_calendar_v3',true) is distinct from '1' and current_setting('snote.google_calendar_import',true) is distinct from '1'
 and exists(select 1 from snote_google_calendar_private.event_details d where d.event_id=old.id and (d.external_recurrence or d.details?'startDateTime' or d.details?'title' or d.details?'notes' or d.details->>'endTime' is not null or d.details->>'timeZone'<>'Asia/Seoul')) then
  raise exception 'SCHEDULE_CLIENT_UPDATE_REQUIRED' using errcode='22023';
 end if;return new;
end$$;
drop trigger if exists snote_google_calendar_legacy_write_guard on snote_schedule_private.events;
create trigger snote_google_calendar_legacy_write_guard before update on snote_schedule_private.events for each row execute function snote_google_calendar_private.guard_legacy_write();

create or replace function snote_google_calendar_private.worker_api(p_action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c snote_google_calendar_private.connections;s snote_google_calendar_private.oauth_states;ac snote_google_calendar_private.account_calendars;
 q snote_google_calendar_private.sync_queue;m snote_google_calendar_private.event_mappings;e snote_schedule_private.events;w snote_google_calendar_private.webhook_channels;
 r record;item jsonb;v jsonb;x jsonb;out jsonb;items jsonb:='[]';n integer;lim integer;sid uuid;token uuid;owner uuid;company uuid;gen bigint;src text;flag text;k text;changed boolean;fields jsonb;ex snote_google_calendar_private.schedule_exceptions;snapshot_state snote_google_calendar_private.sync_state;
begin
 perform snote_google_calendar_private.service_actor();
 if p is null then p:='{}';end if;
 if jsonb_typeof(p)<>'object' or octet_length(p::text)>1048576 then raise exception 'GCAL_INVALID_PAYLOAD' using errcode='22023';end if;
 if p_action='oauth_begin' then
  company:=(p->>'companyId')::uuid;owner:=(p->>'ownerId')::uuid;sid:=(p->>'sessionId')::uuid;
  if not snote_google_calendar_private.active_member(company,owner) then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='42501';end if;
  perform 1 from snote_operator_private.verified_session(owner,sid);
  if not snote_google_calendar_private.valid_cipher(p->'pkceCipher') or length(p->>'redirectUri') not between 1 and 2048 then raise exception 'GCAL_INVALID_OAUTH' using errcode='22023';end if;
  insert into snote_google_calendar_private.connections(company_id,owner_id) values(company,owner) on conflict do nothing;
  select * into c from snote_google_calendar_private.connections where company_id=company and owner_id=owner for update;
  if c.cleanup_token is not null and c.updated_at>clock_timestamp()-interval'2 minutes' then raise exception 'GCAL_DISCONNECT_PENDING' using errcode='40001';end if;
  delete from snote_google_calendar_private.oauth_states where connection_id=c.id and (expires_at<clock_timestamp() or completed_at is not null);
  if (select count(*) from snote_google_calendar_private.oauth_states where connection_id=c.id and completed_at is null)>=5 then raise exception 'GCAL_OAUTH_RATE_LIMIT' using errcode='22023';end if;
  insert into snote_google_calendar_private.oauth_states(state_hash,connection_id,company_id,owner_id,session_id,expected_generation,expected_revision,browser_hash,nonce_hash,pkce_cipher,redirect_uri,expires_at)
  values(p->>'stateHash',c.id,company,owner,sid,c.generation,c.revision,p->>'browserHash',p->>'nonceHash',p->'pkceCipher',p->>'redirectUri',clock_timestamp()+interval'10 minutes');
  return jsonb_build_object('connectionId',c.id,'companyId',company,'ownerId',owner,'generation',c.generation,'revision',c.revision,'expiresAt',clock_timestamp()+interval'10 minutes');
 elsif p_action='oauth_fail' then
  select * into s from snote_google_calendar_private.oauth_states where state_hash=p->>'stateHash' for update;
  if not found or s.consumed_at is null or s.completion_token is distinct from (p->>'completionToken')::uuid or s.completed_at is not null then raise exception 'GCAL_INVALID_STATE' using errcode='42501';end if;
  if p->>'errorCode'!~'^[A-Z0-9_]{1,80}$' then raise exception 'GCAL_INVALID_ERROR_CODE' using errcode='22023';end if;
  update snote_google_calendar_private.oauth_states set completed_at=clock_timestamp(),error_code=p->>'errorCode',pkce_cipher='{}' where state_hash=s.state_hash;
  return jsonb_build_object('ok',true);
 elsif p_action in('oauth_consume','oauth_target','connect') then
  select * into s from snote_google_calendar_private.oauth_states where state_hash=p->>'stateHash' for update;
  if not found or s.expires_at<=clock_timestamp() or s.completed_at is not null or not snote_google_calendar_private.active_member(s.company_id,s.owner_id) then raise exception 'GCAL_INVALID_STATE' using errcode='42501';end if;
  perform 1 from snote_operator_private.verified_session(s.owner_id,s.session_id);
  select * into c from snote_google_calendar_private.connections where id=s.connection_id for update;
  if c.generation<>s.expected_generation or c.revision<>s.expected_revision then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='40001';end if;
  if p_action='oauth_consume' then
   if s.consumed_at is not null or s.browser_hash is distinct from p->>'browserHash' then raise exception 'GCAL_INVALID_STATE' using errcode='42501';end if;
   update snote_google_calendar_private.oauth_states set consumed_at=clock_timestamp(),completion_token=gen_random_uuid() where state_hash=s.state_hash returning * into s;
   return jsonb_build_object('stateHash',s.state_hash,'connectionId',c.id,'companyId',s.company_id,'ownerId',s.owner_id,'sessionId',s.session_id,'completionToken',s.completion_token,'generation',c.generation,'credentialVersion',c.credential_version,'pkceCipher',s.pkce_cipher,'nonceHash',s.nonce_hash,'redirectUri',s.redirect_uri,'connection',snote_google_calendar_private.connection_value(c,true));
  end if;
  if s.consumed_at is null or s.completion_token is distinct from (p->>'completionToken')::uuid or length(p->>'googleSub') not between 1 and 255 then raise exception 'GCAL_INVALID_STATE' using errcode='42501';end if;
  if p_action='oauth_target' then
   insert into snote_google_calendar_private.account_calendars(connection_id,google_sub) values(c.id,p->>'googleSub') on conflict do nothing;
   select * into ac from snote_google_calendar_private.account_calendars where connection_id=c.id and google_sub=p->>'googleSub';
   gen:=case when c.google_sub=p->>'googleSub' then c.generation else c.generation+1 end;
   update snote_google_calendar_private.oauth_states set target_sub=p->>'googleSub',target_calendar_key=ac.calendar_key,target_generation=gen where state_hash=s.state_hash;
   return jsonb_build_object('connectionId',c.id,'companyId',c.company_id,'ownerId',c.owner_id,'calendarKey',ac.calendar_key,'calendarId',ac.calendar_id,'calendarName',ac.calendar_name,'expectedGeneration',c.generation,'targetGeneration',gen,'generation',gen,'credentialVersion',c.credential_version);
  end if;
  if s.target_sub is distinct from p->>'googleSub' or s.target_generation is null or not snote_google_calendar_private.valid_cipher(p->'tokensCipher') then raise exception 'GCAL_INVALID_OAUTH' using errcode='22023';end if;
  select * into ac from snote_google_calendar_private.account_calendars where connection_id=c.id and calendar_key=s.target_calendar_key;
  if c.calendar_key is distinct from ac.calendar_key then
   update snote_google_calendar_private.webhook_channels set active=false where connection_id=c.id;
   delete from snote_google_calendar_private.sync_state where connection_id=c.id;
  end if;
  update snote_google_calendar_private.connections set generation=s.target_generation,revision=revision+1,credential_version=credential_version+1,google_sub=s.target_sub,google_email=p->>'googleEmail',calendar_key=ac.calendar_key,calendar_id=ac.calendar_id,calendar_name=ac.calendar_name,tokens_cipher=p->'tokensCipher',access_expires_at=(p->>'accessExpiresAt')::timestamptz,scopes=array(select jsonb_array_elements_text(coalesce(p->'scopes','[]'))),enabled=true,status=case when ac.calendar_uncertain then 'calendar_uncertain' else 'connected' end,last_error_code=null,cleanup_token=null,pending_calendar_id=ac.pending_calendar_id,calendar_attempt=ac.calendar_attempt,calendar_attempt_started_at=null,updated_at=clock_timestamp() where id=c.id returning * into c;
  update snote_google_calendar_private.oauth_states set completed_at=clock_timestamp(),pkce_cipher='{}' where state_hash=s.state_hash;
  insert into snote_google_calendar_private.sync_state(connection_id) values(c.id) on conflict do nothing;
  update snote_google_calendar_private.sync_queue set lease_token=null,leased_until=null where connection_id=c.id;
  update snote_google_calendar_private.event_mappings set status='pending',generation=c.generation where connection_id=c.id and calendar_key=c.calendar_key and status<>'conflict';
  perform snote_google_calendar_private.enqueue(c.id,'connect');return snote_google_calendar_private.connection_value(c,true);
 elsif p_action in('recover_calendar_prepare','recover_calendar') then
  company:=(p->>'companyId')::uuid;owner:=(p->>'ownerId')::uuid;
  if not snote_google_calendar_private.active_member(company,owner) then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='42501';end if;
  perform 1 from snote_operator_private.verified_session(owner,(p->>'sessionId')::uuid);
  select * into c from snote_google_calendar_private.connections where company_id=company and owner_id=owner for update;
  if c.status<>'calendar_uncertain' or c.revision is distinct from (p->>'expectedRevision')::integer then raise exception 'GCAL_CALENDAR_CHANGED' using errcode='40001';end if;
  if p_action='recover_calendar_prepare' then return jsonb_build_object('connection',snote_google_calendar_private.connection_value(c,true));end if;
  if length(p->>'calendarId') not between 1 and 1024 then raise exception 'GCAL_CALENDAR_CHANGED' using errcode='40001';end if;
  if p?'tokensCipher' then
   if c.credential_version is distinct from (p->>'expectedCredentialVersion')::bigint or not snote_google_calendar_private.valid_cipher(p->'tokensCipher') then raise exception 'GCAL_CREDENTIAL_CHANGED' using errcode='40001';end if;
   update snote_google_calendar_private.connections set tokens_cipher=p->'tokensCipher',access_expires_at=(p->>'accessExpiresAt')::timestamptz,credential_version=credential_version+1 where id=c.id;
  end if;
  update snote_google_calendar_private.account_calendars set calendar_id=p->>'calendarId',calendar_uncertain=false,pending_calendar_id=null,updated_at=clock_timestamp() where connection_id=c.id and calendar_key=c.calendar_key;
  update snote_google_calendar_private.connections set calendar_id=p->>'calendarId',status='connected',last_error_code=null,pending_calendar_id=null,revision=revision+1,updated_at=clock_timestamp() where id=c.id returning * into c;
  update snote_google_calendar_private.sync_queue set lease_token=null,leased_until=null where connection_id=c.id;
  perform snote_google_calendar_private.enqueue(c.id,'recovered');return snote_google_calendar_private.connection_value(c);
 elsif p_action in('disconnect_prepare','disconnect_finish') then
  company:=(p->>'companyId')::uuid;owner:=(p->>'ownerId')::uuid;
  if not snote_google_calendar_private.active_member(company,owner) then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='42501';end if;
  perform 1 from snote_operator_private.verified_session(owner,(p->>'sessionId')::uuid);
  select * into c from snote_google_calendar_private.connections where company_id=company and owner_id=owner for update;
  if not found then return jsonb_build_object('connection',null);end if;
  if p_action='disconnect_prepare' then
   if c.revision is distinct from (p->>'expectedRevision')::integer then raise exception 'GCAL_CONFLICT' using errcode='40001';end if;
   out:=snote_google_calendar_private.connection_value(c,true);token:=gen_random_uuid();
   update snote_google_calendar_private.connections set enabled=false,status='disconnected',revision=revision+1,cleanup_token=token,updated_at=clock_timestamp() where id=c.id returning * into c;
   delete from snote_google_calendar_private.oauth_states where connection_id=c.id;
   update snote_google_calendar_private.sync_queue set pending=false,lease_token=null,leased_until=null where connection_id=c.id;
   update snote_google_calendar_private.webhook_channels set active=false where connection_id=c.id;
   return jsonb_build_object('connection',out,'cleanupToken',token,'revision',c.revision,'credentialVersion',c.credential_version);
  end if;
  if c.cleanup_token is distinct from (p->>'cleanupToken')::uuid or c.revision is distinct from (p->>'revision')::integer or c.enabled then raise exception 'GCAL_CONTEXT_CHANGED' using errcode='40001';end if;
  update snote_google_calendar_private.connections set tokens_cipher=null,access_expires_at=null,cleanup_token=null,credential_version=credential_version+1 where id=c.id returning * into c;
  return snote_google_calendar_private.connection_value(c);
 elsif p_action='claim_jobs' then
  lim:=greatest(1,least(5,coalesce((p->>'limit')::integer,2)));
  for c in select cc.* from snote_google_calendar_private.connections cc left join snote_google_calendar_private.sync_state ss on ss.connection_id=cc.id where cc.enabled and cc.status in('connected','error','conflict','calendar_uncertain') and snote_google_calendar_private.active_member(cc.company_id,cc.owner_id) and coalesce(ss.next_poll_at,'-infinity')<=clock_timestamp() loop perform snote_google_calendar_private.enqueue(c.id,'poll');update snote_google_calendar_private.sync_state set next_poll_at=clock_timestamp()+interval'5 minutes' where connection_id=c.id;end loop;
  for q in select qq.* from snote_google_calendar_private.sync_queue qq join snote_google_calendar_private.connections cc on cc.id=qq.connection_id where qq.pending and qq.due_at<=clock_timestamp() and (qq.leased_until is null or qq.leased_until<clock_timestamp()) and cc.enabled and cc.status in('connected','error','conflict','calendar_uncertain') and snote_google_calendar_private.active_member(cc.company_id,cc.owner_id) order by qq.due_at for update of cc skip locked limit lim loop
   select * into c from snote_google_calendar_private.connections where id=q.connection_id;
   token:=gen_random_uuid();update snote_google_calendar_private.sync_queue set lease_token=token,leased_until=clock_timestamp()+make_interval(secs=>greatest(30,least(120,coalesce((p->>'leaseSeconds')::integer,60)))),claimed_version=version,claimed_revision=c.revision,attempts=attempts+1 where connection_id=c.id returning * into q;
   items:=items||jsonb_build_array(jsonb_build_object('connection',snote_google_calendar_private.connection_value(c,true),'leaseToken',token,'queueVersion',q.version,'reason',q.reason,'attempts',q.attempts));
  end loop;return jsonb_build_object('jobs',items);
 elsif p_action='webhook' then
  select * into w from snote_google_calendar_private.webhook_channels where channel_id=(p->>'channelId')::uuid for update;
  if not found or not w.active or w.expires_at<=clock_timestamp() or w.resource_id is distinct from p->>'resourceId' or w.token_hash is distinct from p->>'tokenHash' or (p->>'messageNumber')!~'^[0-9]{1,40}$' then return jsonb_build_object('accepted',false);end if;
  select * into c from snote_google_calendar_private.connections where id=w.connection_id;
  if not c.enabled or c.generation<>w.generation or not snote_google_calendar_private.active_member(c.company_id,c.owner_id) then return jsonb_build_object('accepted',false);end if;
  if (p->>'messageNumber')::numeric<=w.last_message then return jsonb_build_object('accepted',true,'queued',false,'duplicate',true);end if;
  update snote_google_calendar_private.webhook_channels set last_message=(p->>'messageNumber')::numeric where channel_id=w.channel_id;
  perform snote_google_calendar_private.enqueue(c.id,'webhook');return jsonb_build_object('accepted',true,'queued',true,'duplicate',false);
 end if;
 c:=snote_google_calendar_private.lease((p->>'connectionId')::uuid,(p->>'generation')::bigint,(p->>'leaseToken')::uuid);
 if not c.enabled then raise exception 'GCAL_DISABLED' using errcode='42501';end if;
 if p_action='update_tokens' then
  if c.credential_version is distinct from (p->>'expectedCredentialVersion')::bigint or not snote_google_calendar_private.valid_cipher(p->'tokensCipher') then raise exception 'GCAL_CREDENTIAL_CHANGED' using errcode='40001';end if;
  update snote_google_calendar_private.connections set tokens_cipher=p->'tokensCipher',access_expires_at=(p->>'accessExpiresAt')::timestamptz,credential_version=credential_version+1 where id=c.id returning * into c;return snote_google_calendar_private.connection_value(c,true);
 elsif p_action='calendar_prepare' then
  if c.calendar_id is not null then return jsonb_build_object('allowed',false,'calendarId',c.calendar_id);end if;
  if c.calendar_attempt is not null then
   update snote_google_calendar_private.account_calendars set calendar_uncertain=true where connection_id=c.id and calendar_key=c.calendar_key;update snote_google_calendar_private.connections set status='calendar_uncertain' where id=c.id;
   return jsonb_build_object('allowed',false,'uncertain',true,'pendingCalendarId',c.pending_calendar_id);
  end if;
  token:=gen_random_uuid();update snote_google_calendar_private.account_calendars set calendar_attempt=token where connection_id=c.id and calendar_key=c.calendar_key;update snote_google_calendar_private.connections set calendar_attempt=token,calendar_attempt_started_at=clock_timestamp() where id=c.id;return jsonb_build_object('allowed',true,'attemptToken',token);
 elsif p_action='calendar_commit' then
  if (c.calendar_attempt is null or c.calendar_attempt is distinct from (p->>'attemptToken')::uuid) and (c.pending_calendar_id is null or c.pending_calendar_id is distinct from p->>'calendarId') then raise exception 'GCAL_CALENDAR_ATTEMPT_CHANGED' using errcode='40001';end if;
  if length(p->>'calendarId') not between 1 and 1024 then raise exception 'GCAL_INVALID_CALENDAR' using errcode='22023';end if;
  update snote_google_calendar_private.account_calendars set calendar_id=p->>'calendarId',calendar_name=coalesce(p->>'calendarName',calendar_name),calendar_uncertain=false,pending_calendar_id=null,updated_at=clock_timestamp() where connection_id=c.id and calendar_key=c.calendar_key;
  update snote_google_calendar_private.connections set calendar_id=p->>'calendarId',calendar_name=coalesce(p->>'calendarName',calendar_name),status='connected',pending_calendar_id=null where id=c.id returning * into c;return snote_google_calendar_private.connection_value(c,true);
 elsif p_action='calendar_failed' then
  if c.calendar_attempt is distinct from (p->>'attemptToken')::uuid then raise exception 'GCAL_CALENDAR_ATTEMPT_CHANGED' using errcode='40001';end if;
  update snote_google_calendar_private.account_calendars set pending_calendar_id=p->>'calendarId',calendar_uncertain=coalesce((p->>'uncertain')::boolean,true),calendar_attempt=case when coalesce((p->>'uncertain')::boolean,true) then calendar_attempt else null end where connection_id=c.id and calendar_key=c.calendar_key;update snote_google_calendar_private.connections set pending_calendar_id=p->>'calendarId',status=case when coalesce((p->>'uncertain')::boolean,true) then 'calendar_uncertain' else 'error' end,calendar_attempt=case when coalesce((p->>'uncertain')::boolean,true) then calendar_attempt else null end,last_error_code=p->>'errorCode' where id=c.id;return jsonb_build_object('ok',true);
 elsif p_action='source_page' then
  lim:=greatest(1,least(100,coalesce((p->>'limit')::integer,100)));
  for r in select * from (
   select 'personal:'||ev.id::text sk,'personal' kind,ev.id,ev.revision,ev.deleted_at is not null deleted,snote_google_calendar_private.event_value(ev) ev,mx.id map_id,null::text occurrence_id,null::jsonb extra
   from snote_schedule_private.events ev left join snote_google_calendar_private.event_mappings mx on mx.connection_id=c.id and mx.calendar_key=c.calendar_key and mx.source_key='personal:'||ev.id::text
   where ev.company_id=c.company_id and ev.owner_id=c.owner_id and (mx.id is null or mx.local_revision<>ev.revision or mx.status='pending') and (mx.status is distinct from 'conflict' or mx.conflict_resolution is not null)
   union all
   select 'exception:'||ev.id::text||':'||xx.occurrence_id,'exception',ev.id,xx.revision,xx.cancelled,xx.payload,mx.id,xx.occurrence_id,jsonb_build_object('originalStart',to_char(xx.original_date,'YYYY-MM-DD'),'googleRecurringEventId',pm.google_event_id,'googleEventId',case when xx.occurrence_id like 'google:%' then substr(xx.occurrence_id,8) else null end)
   from snote_google_calendar_private.schedule_exceptions xx join snote_schedule_private.events ev on ev.id=xx.event_id left join snote_google_calendar_private.event_mappings mx on mx.connection_id=c.id and mx.calendar_key=c.calendar_key and mx.source_key='exception:'||ev.id::text||':'||xx.occurrence_id left join snote_google_calendar_private.event_mappings pm on pm.connection_id=c.id and pm.calendar_key=c.calendar_key and pm.source_key='personal:'||ev.id::text
   where ev.company_id=c.company_id and ev.owner_id=c.owner_id and (mx.id is null or mx.local_revision<>xx.revision or mx.status='pending') and (mx.status is distinct from 'conflict' or mx.conflict_resolution is not null)
  ) sources order by sk loop
   if p->>'kind' is not null and r.kind<>p->>'kind' then continue;end if;if p->>'after' is not null and r.sk<=p->>'after' then continue;end if;
   if jsonb_array_length(items)>=lim then return jsonb_build_object('items',items,'nextCursor',items->-1->>'sourceKey','hasMore',true);end if;
   select * into m from snote_google_calendar_private.event_mappings where id=r.map_id;
   items:=items||jsonb_build_array(jsonb_build_object('sourceKey',r.sk,'kind',r.kind,'id',r.id,'revision',r.revision,'deleted',r.deleted,'event',r.ev-'extended','extended',coalesce(r.ev->'extended','{}')||coalesce(r.extra,'{}'),'occurrenceId',r.occurrence_id,'originalStartTime',r.ev->'extended'->'originalStartTime','googleEventId',r.extra->'googleEventId','parentMapping',(select snote_google_calendar_private.mapping_value(pm)||jsonb_build_object('localEvent',snote_google_calendar_private.event_value(ev)-'extended','extended',snote_google_calendar_private.event_value(ev)->'extended') from snote_google_calendar_private.event_mappings pm join snote_schedule_private.events ev on ev.id=pm.event_id where pm.connection_id=c.id and pm.calendar_key=c.calendar_key and pm.source_key='personal:'||r.id::text),'mapping',case when m.id is null then null else snote_google_calendar_private.mapping_value(m) end));
  end loop;
  select coalesce(jsonb_agg(z order by z->>'sourceKey'),'[]') into items from jsonb_array_elements(items)z;return jsonb_build_object('items',items,'nextCursor',null,'hasMore',false);
 elsif p_action='business_snapshot' then
  select role into src from public.zc_members where company_id=c.company_id and user_id=c.owner_id and active;
  select coalesce(jsonb_agg(jsonb_build_object('id',car->>'id','companyId',c.company_id,'ownerId',c.owner_id,'model',car->>'model','purchaseAt',car->>'purchaseAt','contractAt',car->>'contractAt','soldAt',car->>'soldAt','status',car->>'status')),'[]') into items from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]' end) car where d.company_id=c.company_id and d.owner_id=c.owner_id and d.dataset='cars' and src<>'accountant' and (nullif(btrim(car->>'companyId'),'') is null or car->>'companyId'=c.company_id::text) and (nullif(btrim(car->>'company_id'),'') is null or car->>'company_id'=c.company_id::text);
  select coalesce(jsonb_agg(jsonb_build_object('carId',cu.car_id,'companyId',c.company_id,'ownerId',c.owner_id,'contractSavedAt',cu.payload->>'contractSavedAt','contractData',jsonb_build_object('ct-delivery',cu.payload->'contractData'->'ct-delivery'))),'[]') into out from public.zc_customers cu where cu.company_id=c.company_id and cu.owner_id=c.owner_id and src<>'accountant';
  return jsonb_build_object('actor',jsonb_build_object('userId',c.owner_id,'companyId',c.company_id,'role',src),'companyId',c.company_id,'ownerId',c.owner_id,'cars',items,'customers',out);
 elsif p_action in('get_mapping','mapping_page') then
  if p_action='get_mapping' then
   select * into m from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and ((p?'sourceKey' and source_key=p->>'sourceKey') or (p?'googleEventId' and google_event_id=p->>'googleEventId')) limit 1;
   select * into e from snote_schedule_private.events where id=m.event_id and company_id=c.company_id and owner_id=c.owner_id;
   return jsonb_build_object('mapping',case when m.id is null then null else snote_google_calendar_private.mapping_value(m)||jsonb_build_object('localEvent',case when e.id is null then null else snote_google_calendar_private.event_value(e)-'extended' end,'extended',case when e.id is null then null else snote_google_calendar_private.event_value(e)->'extended' end,'currentLocalRevision',e.revision) end);
  end if;
  lim:=greatest(1,least(100,coalesce((p->>'limit')::integer,100)));
  select coalesce(jsonb_agg(snote_google_calendar_private.mapping_value(mm) order by mm.id),'[]') into items from (select * from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and (p->>'kind' is null or kind=p->>'kind') and (p->>'resolution' is null or conflict_resolution=p->>'resolution') and (p->>'after' is null or id>(p->>'after')::uuid) order by id limit lim)mm;
  return jsonb_build_object('items',items,'nextCursor',case when jsonb_array_length(items)=lim then items->-1->>'id' end,'hasMore',jsonb_array_length(items)=lim);
 elsif p_action='upsert_mapping' then
  select * into m from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and source_key=p->>'sourceKey' for update;
  if m.id is not null and m.version is distinct from (p->>'expectedVersion')::integer then raise exception 'GCAL_MAPPING_CONFLICT' using errcode='40001';end if;
  if m.id is null and coalesce((p->>'expectedVersion')::integer,0)<>0 then raise exception 'GCAL_MAPPING_CONFLICT' using errcode='40001';end if;
  if p->>'eventId' is not null and not exists(select 1 from snote_schedule_private.events where id=(p->>'eventId')::uuid and company_id=c.company_id and owner_id=c.owner_id) then raise exception 'GCAL_SOURCE_UNAVAILABLE' using errcode='42501';end if;
  insert into snote_google_calendar_private.event_mappings(connection_id,calendar_key,generation,source_key,kind,event_id,google_event_id,etag,google_updated,local_revision,local_hash,google_hash,synced_hash,status,remote_snapshot,calendar_override)
  values(c.id,c.calendar_key,c.generation,p->>'sourceKey',p->>'kind',(p->>'eventId')::uuid,p->>'googleEventId',p->>'etag',(p->>'googleUpdated')::timestamptz,coalesce((p->>'localRevision')::integer,0),p->>'localHash',p->>'googleHash',p->>'syncedHash',coalesce(p->>'status','synced'),p->'remoteSnapshot',p->'calendarOverride')
  on conflict(connection_id,calendar_key,source_key) do update set generation=excluded.generation,google_event_id=excluded.google_event_id,etag=excluded.etag,google_updated=excluded.google_updated,local_revision=excluded.local_revision,local_hash=excluded.local_hash,google_hash=excluded.google_hash,synced_hash=excluded.synced_hash,status=excluded.status,remote_snapshot=excluded.remote_snapshot,calendar_override=case when p?'calendarOverride' then nullif(p->'calendarOverride','null'::jsonb) else event_mappings.calendar_override end,conflict_resolution=case when excluded.status in('synced','deleted','conflict') then null else event_mappings.conflict_resolution end,version=event_mappings.version+1,updated_at=clock_timestamp() returning * into m;
  return jsonb_build_object('mapping',snote_google_calendar_private.mapping_value(m));
 elsif p_action='import_event' then
  select * into m from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and google_event_id=p->>'googleEventId' for update;
  if m.id is not null and p?'expectedMappingVersion' and m.version is distinct from (p->>'expectedMappingVersion')::integer then raise exception 'GCAL_MAPPING_CONFLICT' using errcode='40001';end if;
  if m.id is not null and m.kind in('business','exception') then
   update snote_google_calendar_private.event_mappings set calendar_override=case when coalesce((p->>'deleted')::boolean,false) then jsonb_build_object('deleted',true) else jsonb_build_object('deleted',false,'event',(p->'canonical'->'event')||jsonb_build_object('extended',(p->'canonical'->'extended')||jsonb_build_object('source','business','calendarOnly',true))) end,etag=p->>'etag',google_updated=(p->>'googleUpdated')::timestamptz,google_hash=p->'canonical'->>'hash',synced_hash=p->'canonical'->>'hash',remote_snapshot=p->'remoteSnapshot',status='synced',version=version+1,updated_at=clock_timestamp(),conflict_resolution=null where id=m.id returning * into m;
   return jsonb_build_object('mapping',snote_google_calendar_private.mapping_value(m));
  end if;
  select * into e from snote_schedule_private.events where id=m.event_id and company_id=c.company_id and owner_id=c.owner_id for update;
  if e.id is not null and e.revision is distinct from coalesce((p->>'expectedLocalRevision')::integer,m.local_revision) then
   update snote_google_calendar_private.event_mappings set remote_snapshot=p->'remoteSnapshot',google_hash=p->'canonical'->>'hash',etag=p->>'etag',google_updated=(p->>'googleUpdated')::timestamptz,status='conflict',conflict_resolution=null,version=version+1,updated_at=clock_timestamp() where id=m.id returning * into m;
   return jsonb_build_object('conflict',true,'mapping',snote_google_calendar_private.mapping_value(m));
  end if;
  if coalesce((p->>'deleted')::boolean,false) and e.id is null then return jsonb_build_object('ignored',true);end if;
  flag:=current_setting('snote.google_calendar_import',true);perform set_config('snote.google_calendar_import','1',true);
  if coalesce((p->>'deleted')::boolean,false) then
   update snote_schedule_private.events set deleted_at=coalesce(deleted_at,clock_timestamp()),revision=case when deleted_at is null then revision+1 else revision end,updated_at=clock_timestamp() where id=e.id returning * into e;
  else
   v:=p->'canonical'->'event';x:=snote_google_calendar_private.extended(p->'canonical'->'extended','{}',true);
   if e.id is not null then
    out:=snote_google_calendar_private.event_value(e);v:=v||jsonb_build_object('id',e.id);
    if jsonb_typeof(p->'patchFields')='array' then
     fields:=out-'extended'-array['revision','createdAt','updatedAt'];for k in select jsonb_array_elements_text(p->'patchFields') loop if k in('title','notes','eventDate','endDate','time','recurrence','completed') then fields:=jsonb_set(fields,array[k],coalesce(v->k,'null'));end if;end loop;v:=fields;
    end if;
    if jsonb_typeof(p->'extendedPatchFields')='array' then
     fields:=out->'extended';for k in select jsonb_array_elements_text(p->'extendedPatchFields') loop fields:=jsonb_set(fields,array[k],coalesce(x->k,'null'));end loop;x:=snote_google_calendar_private.extended(fields,'{}',true);
    end if;
   else v:=v||jsonb_build_object('id',gen_random_uuid());end if;
   v:=snote_schedule_private.validate_event(v-array['revision','createdAt','updatedAt','extended']);
   insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,event_time,completed,recurrence,revision) values((v->>'id')::uuid,c.company_id,c.owner_id,v->>'title',v->>'notes',(v->>'eventDate')::date,(v->>'endDate')::date,(v->>'time')::time,(v->>'completed')::boolean,v->>'recurrence',1)
   on conflict(id) do update set title=excluded.title,notes=excluded.notes,event_date=excluded.event_date,end_date=excluded.end_date,event_time=excluded.event_time,completed=excluded.completed,recurrence=excluded.recurrence,revision=events.revision+1,updated_at=clock_timestamp(),deleted_at=null where events.company_id=c.company_id and events.owner_id=c.owner_id returning * into e;
   if not found then raise exception 'GCAL_SOURCE_UNAVAILABLE' using errcode='42501';end if;
   insert into snote_google_calendar_private.event_details(event_id,company_id,owner_id,details,external_recurrence,origin) values(e.id,c.company_id,c.owner_id,x,(x->>'externalRecurrence')::boolean,'google') on conflict(event_id) do update set details=excluded.details,external_recurrence=excluded.external_recurrence,updated_at=clock_timestamp();
  end if;
  perform set_config('snote.google_calendar_import',coalesce(flag,''),true);
  insert into snote_google_calendar_private.event_mappings(connection_id,calendar_key,generation,source_key,kind,event_id,google_event_id,etag,google_updated,local_revision,local_hash,google_hash,synced_hash,status,remote_snapshot,imported_from_google)
  values(c.id,c.calendar_key,c.generation,'personal:'||e.id::text,'personal',e.id,p->>'googleEventId',p->>'etag',(p->>'googleUpdated')::timestamptz,e.revision,p->>'localHash',p->'canonical'->>'hash',p->'canonical'->>'hash',case when e.deleted_at is not null then 'deleted' else 'synced' end,p->'remoteSnapshot',m.id is null) on conflict(connection_id,calendar_key,source_key) do update set local_revision=excluded.local_revision,local_hash=coalesce(excluded.local_hash,event_mappings.local_hash),google_hash=excluded.google_hash,synced_hash=excluded.synced_hash,etag=excluded.etag,google_updated=excluded.google_updated,status=excluded.status,remote_snapshot=excluded.remote_snapshot,version=event_mappings.version+1,conflict_resolution=null,updated_at=clock_timestamp() returning * into m;
  return jsonb_build_object('event',snote_google_calendar_private.event_value(e),'mapping',snote_google_calendar_private.mapping_value(m));
 elsif p_action='begin_full_sync' then
  insert into snote_google_calendar_private.sync_state(connection_id) values(c.id) on conflict do nothing;
  select * into snapshot_state from snote_google_calendar_private.sync_state where connection_id=c.id for update;
  if coalesce((p->>'restart')::boolean,false) or not snapshot_state.full_resync or snapshot_state.sync_token is not null or snapshot_state.snapshot_id is null or snapshot_state.snapshot_calendar_key is distinct from c.calendar_key or snapshot_state.snapshot_generation is distinct from c.generation then
   update snote_google_calendar_private.sync_state set sync_token=null,page_token=null,full_resync=true,snapshot_id=gen_random_uuid(),snapshot_calendar_key=c.calendar_key,snapshot_generation=c.generation where connection_id=c.id returning * into snapshot_state;
  end if;
  return jsonb_build_object('snapshotId',snapshot_state.snapshot_id,'pageToken',snapshot_state.page_token);
 elsif p_action='save_cursor' then
  select * into snapshot_state from snote_google_calendar_private.sync_state where connection_id=c.id for update;
  if p?'snapshotId' then
   if snapshot_state.snapshot_id is null or snapshot_state.snapshot_id is distinct from (p->>'snapshotId')::uuid or snapshot_state.snapshot_calendar_key is distinct from c.calendar_key or snapshot_state.snapshot_generation is distinct from c.generation then raise exception 'GCAL_SNAPSHOT_CHANGED' using errcode='40001';end if;
   -- A lost final-page acknowledgement can be retried without another delete
   -- or conflict revision. An old snapshot cannot advance a different cursor.
   if not snapshot_state.full_resync and snapshot_state.sync_token is not distinct from p->>'syncToken' and snapshot_state.page_token is null and p->>'pageToken' is null then return jsonb_build_object('ok',true,'duplicate',true);end if;
   if not snapshot_state.full_resync or snapshot_state.sync_token is not null or snapshot_state.page_token is distinct from p->>'expectedPageToken' then raise exception 'GCAL_SNAPSHOT_CHANGED' using errcode='40001';end if;
   if jsonb_typeof(p->'seenEventIds') is distinct from 'array' or jsonb_array_length(p->'seenEventIds')>25 then raise exception 'GCAL_INVALID_CURSOR' using errcode='22023';end if;
   for item in select value from jsonb_array_elements(p->'seenEventIds') loop
    if jsonb_typeof(item)<>'string' or length(item#>>'{}') not between 1 and 1024 or (item#>>'{}')~'[[:cntrl:]]' then raise exception 'GCAL_INVALID_CURSOR' using errcode='22023';end if;
   end loop;
   if coalesce((p->>'fullResync')::boolean,false) then
    if p->>'syncToken' is not null or nullif(p->>'pageToken','') is null or p->>'pageToken'=snapshot_state.page_token then raise exception 'GCAL_INVALID_CURSOR' using errcode='22023';end if;
   elsif nullif(p->>'syncToken','') is null or p->>'pageToken' is not null then raise exception 'GCAL_INVALID_CURSOR' using errcode='22023';end if;
   update snote_google_calendar_private.event_mappings set seen_snapshot=snapshot_state.snapshot_id where connection_id=c.id and calendar_key=c.calendar_key and google_event_id in(select jsonb_array_elements_text(p->'seenEventIds'));
   if not coalesce((p->>'fullResync')::boolean,false) and c.mode<>'to_google' and 'personal'=any(c.topics) then
    -- Only omitted copies originally imported through this exact calendar are
    -- candidates. Keep originals, business sources, other accounts and edits.
    flag:=current_setting('snote.google_calendar_import',true);perform set_config('snote.google_calendar_import','1',true);
    for m in select mm.* from snote_google_calendar_private.event_mappings mm join snote_schedule_private.events ev on ev.id=mm.event_id and ev.company_id=c.company_id and ev.owner_id=c.owner_id join snote_google_calendar_private.event_details dd on dd.event_id=ev.id and dd.company_id=c.company_id and dd.owner_id=c.owner_id and dd.origin='google'
     where mm.connection_id=c.id and mm.calendar_key=c.calendar_key and mm.kind='personal' and mm.imported_from_google and mm.google_event_id is not null and mm.seen_snapshot is distinct from snapshot_state.snapshot_id and mm.status<>'deleted' order by mm.id for update of mm loop
     select * into e from snote_schedule_private.events where id=m.event_id and company_id=c.company_id and owner_id=c.owner_id for update;
     if e.revision<>m.local_revision or m.status in('conflict','pending') or m.conflict_resolution is not null then
      update snote_google_calendar_private.event_mappings set status='conflict',conflict_resolution=null,remote_snapshot=jsonb_build_object('deleted',true),google_hash=null,version=version+1,updated_at=clock_timestamp() where id=m.id;
     else
      update snote_schedule_private.events set deleted_at=coalesce(deleted_at,clock_timestamp()),revision=case when deleted_at is null then revision+1 else revision end,updated_at=clock_timestamp() where id=e.id returning * into e;
      update snote_google_calendar_private.event_mappings set status='deleted',local_revision=e.revision,local_hash=null,google_hash=null,synced_hash=null,remote_snapshot=jsonb_build_object('deleted',true),calendar_override=null,version=version+1,updated_at=clock_timestamp() where id=m.id;
      delete from snote_google_calendar_private.instance_cache where connection_id=c.id and calendar_key=c.calendar_key and event_id=e.id;
      delete from snote_google_calendar_private.instance_ranges where connection_id=c.id and calendar_key=c.calendar_key and event_id=e.id;
     end if;
    end loop;
    perform set_config('snote.google_calendar_import',coalesce(flag,''),true);
   end if;
  elsif snapshot_state.full_resync and snapshot_state.snapshot_id is not null then raise exception 'GCAL_SNAPSHOT_REQUIRED' using errcode='40001';end if;
  insert into snote_google_calendar_private.sync_state(connection_id,sync_token,page_token,full_resync,last_pull_at,next_poll_at) values(c.id,p->>'syncToken',p->>'pageToken',coalesce((p->>'fullResync')::boolean,false),clock_timestamp(),clock_timestamp()+interval'5 minutes')
  on conflict(connection_id) do update set sync_token=case when p?'syncToken' then excluded.sync_token else sync_state.sync_token end,page_token=excluded.page_token,full_resync=excluded.full_resync,last_pull_at=excluded.last_pull_at,next_poll_at=excluded.next_poll_at;return jsonb_build_object('ok',true);
 elsif p_action in('range_requests','invalidate_ranges','cache_instances') then
  if p_action='invalidate_ranges' then insert into snote_google_calendar_private.event_details(event_id,company_id,owner_id,external_recurrence) select ev.id,c.company_id,c.owner_id,true from snote_schedule_private.events ev join snote_google_calendar_private.event_mappings mm on mm.event_id=ev.id where mm.connection_id=c.id and mm.calendar_key=c.calendar_key and mm.google_event_id=p->>'googleMasterId' and mm.kind='personal' on conflict(event_id) do update set external_recurrence=true;update snote_google_calendar_private.instance_ranges set complete=false,page_token=null,load_token=gen_random_uuid(),updated_at=clock_timestamp() where connection_id=c.id and calendar_key=c.calendar_key and google_master_id=p->>'googleMasterId';return jsonb_build_object('ok',true);end if;
  if p_action='range_requests' then
   -- A rolling three-month window is also maintained while S-NOTE is closed.
   insert into snote_google_calendar_private.instance_ranges(connection_id,calendar_key,event_id,google_master_id,range_start,range_end)
   select c.id,c.calendar_key,ev.id,mm.google_event_id,(date_trunc('month',clock_timestamp() at time zone 'Asia/Seoul')-interval'1 month')::date,(date_trunc('month',clock_timestamp() at time zone 'Asia/Seoul')+interval'2 months')::date from snote_schedule_private.events ev join snote_google_calendar_private.event_details dd on dd.event_id=ev.id and dd.external_recurrence join snote_google_calendar_private.event_mappings mm on mm.event_id=ev.id and mm.connection_id=c.id and mm.calendar_key=c.calendar_key and mm.kind='personal' where ev.deleted_at is null on conflict do nothing;
   select coalesce(jsonb_agg(jsonb_build_object('id',rr.id,'eventId',rr.event_id,'googleMasterId',rr.google_master_id,'rangeStart',to_char(rr.range_start,'YYYY-MM-DD'),'rangeEnd',to_char(rr.range_end,'YYYY-MM-DD'),'pageToken',rr.page_token,'loadToken',rr.load_token,'masterEtag',rr.master_etag)),'[]') into items from (select * from snote_google_calendar_private.instance_ranges where connection_id=c.id and calendar_key=c.calendar_key and not complete order by updated_at,id limit greatest(1,least(12,coalesce((p->>'limit')::integer,12))))rr;return jsonb_build_object('ranges',items);
  end if;
  select * into r from snote_google_calendar_private.instance_ranges where connection_id=c.id and calendar_key=c.calendar_key and event_id=(p->>'eventId')::uuid and range_start=(p->>'rangeStart')::date and range_end=(p->>'rangeEnd')::date for update;
  if not found then raise exception 'GCAL_RANGE_UNAVAILABLE' using errcode='22023';end if;
  if r.load_token is distinct from (p->>'loadToken')::uuid or (p?'masterEtag' and r.master_etag is distinct from p->>'masterEtag') then raise exception 'GCAL_RANGE_CHANGED' using errcode='40001';end if;
  select * into e from snote_schedule_private.events where id=r.event_id and company_id=c.company_id and owner_id=c.owner_id;
  if e.id is null then raise exception 'GCAL_SOURCE_UNAVAILABLE' using errcode='42501';end if;
  for item in select value from jsonb_array_elements(p->'items') loop
   if item->'canonical'->>'deleted'='true' or item->'canonical'->'event'='null'::jsonb then delete from snote_google_calendar_private.instance_cache where connection_id=c.id and calendar_key=c.calendar_key and google_event_id=item->>'googleEventId';continue;end if;
   v:=item->'canonical'->'event';x:=snote_google_calendar_private.extended(item->'canonical'->'extended','{}',true);
   out:=snote_google_calendar_private.event_value(e)||(v-array['id','eventDate','endDate','recurrence'])||jsonb_build_object('id',e.id,'seriesId',e.id,'occurrenceId','google:'||(item->>'googleEventId'),'occurrenceStartDate',v->>'eventDate','occurrenceEndDate',v->>'endDate','extended',x||jsonb_build_object('source','google','googleEventId',item->>'googleEventId','googleRecurringEventId',r.google_master_id,'originalStartTime',item->'originalStart','masterStartDate',to_char(e.event_date,'YYYY-MM-DD'),'masterEndDate',to_char(coalesce(e.end_date,e.event_date),'YYYY-MM-DD'),'masterTime',case when e.event_time is null then null else to_char(e.event_time,'HH24:MI') end));
   insert into snote_google_calendar_private.instance_cache(connection_id,calendar_key,event_id,google_event_id,etag,payload,original_start,actual_start,actual_end,seen_load) values(c.id,c.calendar_key,e.id,item->>'googleEventId',item->>'etag',out,item->'originalStart',(v->>'eventDate')::date,(v->>'endDate')::date,r.load_token) on conflict(connection_id,calendar_key,google_event_id) do update set payload=excluded.payload,etag=excluded.etag,original_start=excluded.original_start,actual_start=excluded.actual_start,actual_end=excluded.actual_end,seen_load=excluded.seen_load,updated_at=clock_timestamp();
  end loop;
  update snote_google_calendar_private.instance_ranges set complete=coalesce((p->>'complete')::boolean,false),page_token=p->>'nextPageToken',updated_at=clock_timestamp() where id=r.id;
  if coalesce((p->>'complete')::boolean,false) then delete from snote_google_calendar_private.instance_cache where connection_id=c.id and calendar_key=c.calendar_key and event_id=e.id and actual_start<=r.range_end and actual_end>=r.range_start and seen_load<>r.load_token;end if;
  return jsonb_build_object('ok',true);
 elsif p_action='watch_prepare' then
  insert into snote_google_calendar_private.webhook_channels(channel_id,connection_id,generation,token_hash,expires_at) values((p->>'channelId')::uuid,c.id,c.generation,p->>'tokenHash',(p->>'expiresAt')::timestamptz);return jsonb_build_object('ok',true);
 elsif p_action='watch_commit' then
  update snote_google_calendar_private.webhook_channels set resource_id=p->>'resourceId',resource_uri=p->>'resourceUri',expires_at=(p->>'expiresAt')::timestamptz,active=true where channel_id=(p->>'channelId')::uuid and connection_id=c.id and generation=c.generation;
  if not found then raise exception 'GCAL_CHANNEL_CHANGED' using errcode='40001';end if;
  update snote_google_calendar_private.webhook_channels set active=false where connection_id=c.id and channel_id<>(p->>'channelId')::uuid;
  update snote_google_calendar_private.sync_state set last_watch_at=clock_timestamp() where connection_id=c.id;return jsonb_build_object('ok',true);
 elsif p_action in('finish_job','retry_job','release_job') then
  select * into q from snote_google_calendar_private.sync_queue where connection_id=c.id;
  if q.claimed_version is distinct from (p->>'queueVersion')::bigint then raise exception 'GCAL_QUEUE_CHANGED' using errcode='40001';end if;
  if p_action='finish_job' then
   update snote_google_calendar_private.sync_queue set pending=version<>claimed_version,due_at=clock_timestamp(),lease_token=null,leased_until=null,attempts=0,last_error_code=null where connection_id=c.id;
   update snote_google_calendar_private.connections set last_sync_at=coalesce((p->>'lastSyncAt')::timestamptz,clock_timestamp()),last_error_code=null,status=case when exists(select 1 from snote_google_calendar_private.event_mappings where connection_id=c.id and calendar_key=c.calendar_key and status='conflict') then 'conflict' when calendar_id is null and calendar_attempt is not null then 'calendar_uncertain' else 'connected' end where id=c.id;
  else
   update snote_google_calendar_private.sync_queue set pending=not coalesce((p->>'terminal')::boolean,false),due_at=clock_timestamp()+make_interval(secs=>greatest(1,least(21600,coalesce((p->>'retryAfterSeconds')::integer,30)))),lease_token=null,leased_until=null,last_error_code=p->>'errorCode' where connection_id=c.id;
   if p_action='retry_job' then update snote_google_calendar_private.connections set status=case when status='calendar_uncertain' or p->>'errorCode'='GOOGLE_CALENDAR_CREATION_UNCERTAIN' then 'calendar_uncertain' when coalesce((p->>'terminal')::boolean,false) then 'reauth_required' else 'error' end,last_error_code=p->>'errorCode' where id=c.id;end if;
  end if;
  if p->>'errorCode' is not null and (p->>'errorCode')~'^[A-Z0-9_]{1,80}$' then insert into snote_google_calendar_private.sync_logs(connection_id,generation,phase,error_code) values(c.id,c.generation,'sync',p->>'errorCode');end if;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'GCAL_UNKNOWN_ACTION' using errcode='22023';
end$$;

-- Rich changes stay additive: old Android RPCs and stored legacy values retain
-- their exact schema. This function owns the extra per-event metadata only.
create or replace function snote_google_calendar_private.save_v3(p_company uuid,p_event jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);e snote_schedule_private.events;oldx jsonb;v jsonb;x jsonb;ack jsonb;k text;previous_flag text;
begin
 if p_event is null or jsonb_typeof(p_event)<>'object' then raise exception 'SCHEDULE_INVALID_EVENT' using errcode='22023';end if;
 select * into e from snote_schedule_private.events where id=(p_event->>'id')::uuid and company_id=p_company and owner_id=a for update;
 if e.id is not null and e.deleted_at is not null then raise exception 'SCHEDULE_CONFLICT' using errcode='40001';end if;
 select details into oldx from snote_google_calendar_private.event_details where event_id=e.id;
 x:=snote_google_calendar_private.extended(p_event->'extended',coalesce(oldx,'{}'),false);
 v:=snote_schedule_private.validate_event(p_event-'extended');
 if e.id is not null then
  if v->>'title' is distinct from e.title and not(coalesce(p_event->'extended','{}')?'title') then x:=x-'title';end if;
  if v->>'notes' is distinct from e.notes and not(coalesce(p_event->'extended','{}')?'notes') then x:=x-'notes';end if;
  if (v->>'eventDate')::date is distinct from e.event_date or v->>'time' is distinct from (case when e.event_time is null then null else to_char(e.event_time,'HH24:MI') end) then
   if not(coalesce(p_event->'extended','{}')?'startDateTime') then x:=x-'startDateTime';end if;
  end if;
  if (v->>'endDate')::date is distinct from coalesce(e.end_date,e.event_date) or x->>'endTime' is distinct from oldx->>'endTime' or v->>'time' is distinct from (case when e.event_time is null then null else to_char(e.event_time,'HH24:MI') end) then
   if not(coalesce(p_event->'extended','{}')?'endDateTime') then x:=x-'endDateTime';end if;
  end if;
 end if;
 for k in select unnest(array['startDateTime','endDateTime']) loop if x->k='null'::jsonb then x:=x-k;end if;end loop;
 if e.id is not null and e.revision=p_revision+1 and (snote_schedule_private.event_value(e)-array['revision','createdAt','updatedAt'])=v and coalesce(oldx,snote_google_calendar_private.extended('{}'))=x then
  return jsonb_build_object('ok',true,'duplicate',true,'companyId',p_company,'ownerId',a,'event',snote_google_calendar_private.event_value(e));
 end if;
 if e.id is not null and e.revision<>p_revision then raise exception 'SCHEDULE_CONFLICT' using errcode='40001';end if;
 previous_flag:=current_setting('snote.google_calendar_v3',true);perform set_config('snote.google_calendar_v3','1',true);
 ack:=snote_schedule_private.save_event(p_company,v,p_revision);
 perform set_config('snote.google_calendar_v3',coalesce(previous_flag,''),true);
 select * into e from snote_schedule_private.events where id=(v->>'id')::uuid;
 insert into snote_google_calendar_private.event_details(event_id,company_id,owner_id,details,external_recurrence,origin)
 values(e.id,p_company,a,x,(x->>'externalRecurrence')::boolean,case when x->>'source'='google' then 'google' else 'snote' end)
 on conflict(event_id) do update set details=excluded.details,external_recurrence=excluded.external_recurrence,updated_at=clock_timestamp();
 return ack||jsonb_build_object('event',snote_google_calendar_private.event_value(e));
end$$;

create or replace function snote_google_calendar_private.exception_v3(p_company uuid,p_id uuid,p_occurrence text,p_event jsonb,p_revision integer,p_cancelled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_schedule_private.actor(p_company);e snote_schedule_private.events;ex snote_google_calendar_private.schedule_exceptions;d date;v jsonb;x jsonb;occ jsonb;flag text;
begin
 if p_revision is null or p_revision<1 or p_revision>=2147483647 or p_cancelled is null then raise exception 'SCHEDULE_INVALID_REVISION' using errcode='22023';end if;
 select * into e from snote_schedule_private.events where id=p_id and company_id=p_company and owner_id=a and deleted_at is null for update;
 if not found then raise exception 'SCHEDULE_EVENT_UNAVAILABLE' using errcode='42501';end if;
 if p_occurrence like 'google:%' then
  select (payload->>'occurrenceStartDate')::date into d from snote_google_calendar_private.instance_cache ic join snote_google_calendar_private.connections c on c.id=ic.connection_id and c.calendar_key=ic.calendar_key where ic.event_id=e.id and ic.google_event_id=substr(p_occurrence,8) and c.company_id=p_company and c.owner_id=a;
  if d is null then raise exception 'SCHEDULE_OCCURRENCE_UNAVAILABLE' using errcode='22023';end if;
 else
  if p_occurrence!~('^'||e.id::text||'@[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'SCHEDULE_OCCURRENCE_UNAVAILABLE' using errcode='22023';end if;
  d:=right(p_occurrence,10)::date;
  if not exists(select 1 from snote_schedule_private.occurrences(e,d,d) o where o.occurrence_start=d) then raise exception 'SCHEDULE_OCCURRENCE_UNAVAILABLE' using errcode='22023';end if;
 end if;
 if not p_cancelled then
  v:=snote_schedule_private.validate_event((p_event-'extended')||jsonb_build_object('id',e.id,'recurrence','none'));
  x:=snote_google_calendar_private.extended(p_event->'extended',(snote_google_calendar_private.event_value(e)->'extended')-array['masterStartDate','masterEndDate','masterTime','masterEndTime'],false);
  v:=v||jsonb_build_object('extended',x);else v:=null;end if;
 select * into ex from snote_google_calendar_private.schedule_exceptions where event_id=e.id and occurrence_id=p_occurrence;
 if e.revision=p_revision+1 and ex.revision=e.revision and ex.cancelled=p_cancelled and ex.payload is not distinct from v then null;
 elsif e.revision=p_revision then
  flag:=current_setting('snote.google_calendar_v3',true);perform set_config('snote.google_calendar_v3','1',true);
  update snote_schedule_private.events set revision=revision+1,updated_at=clock_timestamp() where id=e.id returning * into e;
  perform set_config('snote.google_calendar_v3',coalesce(flag,''),true);
  insert into snote_google_calendar_private.schedule_exceptions(event_id,occurrence_id,company_id,owner_id,original_date,actual_start,actual_end,payload,cancelled,revision)
  values(e.id,p_occurrence,p_company,a,d,case when v is null then null else (v->>'eventDate')::date end,case when v is null then null else (v->>'endDate')::date end,v,p_cancelled,e.revision)
  on conflict(event_id,occurrence_id) do update set payload=excluded.payload,cancelled=excluded.cancelled,revision=excluded.revision,actual_start=excluded.actual_start,actual_end=excluded.actual_end,updated_at=clock_timestamp();
 else raise exception 'SCHEDULE_CONFLICT' using errcode='40001';end if;
 if not p_cancelled then occ:=snote_google_calendar_private.event_value(e)||v||jsonb_build_object('id',e.id,'seriesId',e.id,'eventDate',to_char(e.event_date,'YYYY-MM-DD'),'endDate',to_char(coalesce(e.end_date,e.event_date),'YYYY-MM-DD'),'recurrence',e.recurrence,'revision',e.revision,'occurrenceId',p_occurrence,'occurrenceStartDate',v->>'eventDate','occurrenceEndDate',v->>'endDate','extended',(snote_google_calendar_private.event_value(e)->'extended')||x||jsonb_build_object('exception',true,'originalStart',to_char(d,'YYYY-MM-DD'))||case when p_occurrence like 'google:%' then jsonb_build_object('source','google','externalRecurrence',true,'googleEventId',substr(p_occurrence,8)) else '{}'::jsonb end);end if;
 return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',a,'event',snote_google_calendar_private.event_value(e),'occurrenceId',p_occurrence,'cancelled',p_cancelled,'occurrence',occ);
end$$;

create or replace function snote_google_calendar_private.project(p_row snote_schedule_private.events,p_start date,p_end date)
returns jsonb language sql set search_path='' as $$select snote_google_calendar_private.event_value(p_row)||jsonb_build_object('seriesId',p_row.id,'occurrenceId',p_row.id::text||'@'||to_char(p_start,'YYYY-MM-DD'),'occurrenceStartDate',to_char(p_start,'YYYY-MM-DD'),'occurrenceEndDate',to_char(p_end,'YYYY-MM-DD'));$$;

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
 select coalesce(jsonb_agg(jsonb_build_object('sourceKey',m.source_key,'event',case when m.calendar_override->>'deleted'='true' then null else coalesce(m.calendar_override->'event',m.calendar_override) end,'deleted',coalesce((m.calendar_override->>'deleted')::boolean,false),'revision',m.version)),'[]') into overlays from snote_google_calendar_private.event_mappings m where m.connection_id=c.id and m.calendar_key=c.calendar_key and m.kind='business' and m.calendar_override is not null;
 return base||jsonb_build_object('schemaVersion',3,'counts',counts,'truncated',jsonb_build_object('calendar',(counts->>'calendar')::integer>500,'today',(counts->>'today')::integer>50,'upcoming',(counts->>'upcoming')::integer>50,'overdue',(counts->>'overdue')::integer>50),'dayCounts',daycounts,'businessOverlays',overlays,'instanceState',jsonb_build_object('pending',pending,'rangeStart',base->'rangeStart','rangeEnd',base->'rangeEnd'));
end$$;

-- A business outbox only queues the owning user's calendar. It never writes
-- source cars, contracts, accounting rows, documents, or another user's data.
create or replace function snote_google_calendar_private.business_changed()
returns trigger language plpgsql security definer set search_path='' as $$declare cid uuid;oid uuid;conn uuid;begin
 if tg_op='DELETE' then cid:=old.company_id;oid:=old.owner_id;else cid:=new.company_id;oid:=new.owner_id;end if;
 if tg_table_name='zc_datasets' then if tg_op='DELETE' then if old.dataset<>'cars' then return old;end if;else if new.dataset<>'cars' then return new;end if;end if;end if;
 select id into conn from snote_google_calendar_private.connections where company_id=cid and owner_id=oid and mode<>'from_google';
 if conn is not null then perform snote_google_calendar_private.enqueue(conn,'business_changed');end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
drop trigger if exists snote_google_calendar_business_outbox on public.zc_datasets;
create trigger snote_google_calendar_business_outbox after insert or update or delete on public.zc_datasets for each row execute function snote_google_calendar_private.business_changed();
drop trigger if exists snote_google_calendar_customer_outbox on public.zc_customers;
create trigger snote_google_calendar_customer_outbox after insert or update or delete on public.zc_customers for each row execute function snote_google_calendar_private.business_changed();

create or replace function public.snote_google_calendar_v1(p_expected_company_id uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.user_api(p_expected_company_id,p_action,p_payload);$$;
create or replace function public.snote_google_calendar_worker_v1(p_action text,p_payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.worker_api(p_action,p_payload);$$;
create or replace function public.snote_schedule_list_v3(p_expected_company_id uuid,p_month text)
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.list_v3(p_expected_company_id,p_month);$$;
create or replace function public.snote_schedule_save_v3(p_expected_company_id uuid,p_event jsonb,p_expected_revision integer)
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.save_v3(p_expected_company_id,p_event,p_expected_revision);$$;
create or replace function public.snote_schedule_exception_v3(p_expected_company_id uuid,p_event_id uuid,p_occurrence_id text,p_event jsonb,p_expected_revision integer,p_cancelled boolean default false)
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.exception_v3(p_expected_company_id,p_event_id,p_occurrence_id,p_event,p_expected_revision,p_cancelled);$$;
create or replace function snote_google_calendar_private.delete_v3(p_company uuid,p_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$declare r jsonb;flag text;begin
 perform snote_schedule_private.actor(p_company);flag:=current_setting('snote.google_calendar_v3',true);perform set_config('snote.google_calendar_v3','1',true);
 r:=snote_schedule_private.delete_event(p_company,p_id,p_revision);perform set_config('snote.google_calendar_v3',coalesce(flag,''),true);return r;
end$$;
create or replace function public.snote_schedule_delete_v3(p_expected_company_id uuid,p_event_id uuid,p_expected_revision integer)
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.delete_v3(p_expected_company_id,p_event_id,p_expected_revision);$$;

-- Optional host facilities are detected rather than required by offline tests.
-- pg_net dispatch is inert until project operators add both Vault secrets.
do $extension$ begin
 if exists(select 1 from pg_available_extensions where name='pg_net') and not exists(select 1 from pg_extension where extname='pg_net') then execute 'create extension pg_net with schema extensions';end if;
end $extension$;
create or replace function snote_google_calendar_private.dispatch()
returns void language plpgsql security definer set search_path='' as $$declare worker_url text;worker_secret text;begin
 if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return;end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 order by created_at desc limit 1' into worker_url using 'snote_google_calendar_worker_url';
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 order by created_at desc limit 1' into worker_secret using 'snote_google_calendar_worker_secret';
 if worker_url is distinct from 'https://rmlycycleuscfqywbihj.supabase.co/functions/v1/google-calendar-sync/worker' or worker_secret is null or length(worker_secret)<32 then return;end if;
 if not exists(select 1 from snote_google_calendar_private.connections c where c.enabled and c.tokens_cipher is not null and snote_google_calendar_private.active_member(c.company_id,c.owner_id)) then return;end if;
 execute 'select net.http_post(url:=$1,headers:=$2,body:=$3,timeout_milliseconds:=25000)' using worker_url,jsonb_build_object('Content-Type','application/json','X-Snote-Calendar-Worker',worker_secret),'{}'::jsonb;
 -- Metadata expires; real schedule/mapping/history records are retained.
 delete from snote_google_calendar_private.oauth_states where expires_at<clock_timestamp()-interval'1 day';
 delete from snote_google_calendar_private.sync_logs where created_at<clock_timestamp()-interval'30 days';
 delete from snote_google_calendar_private.webhook_channels where expires_at<clock_timestamp()-interval'7 days';
end$$;
create or replace function public.snote_google_calendar_configure_cron(p_enabled boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$declare jid bigint;worker_url text;worker_secret text;begin
 -- Only the project SQL role can invoke this global control. No tenant admin,
 -- browser JWT, or service-role HTTP client receives EXECUTE permission.
 if current_user<>'postgres' then raise exception 'GCAL_PROJECT_OPERATOR_ONLY' using errcode='42501';end if;
 if to_regnamespace('cron') is null then return jsonb_build_object('configured',false,'reason','PG_CRON_UNAVAILABLE');end if;
 if p_enabled then
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then raise exception 'GCAL_DISPATCH_NOT_CONFIGURED' using errcode='22023';end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 order by created_at desc limit 1' into worker_url using 'snote_google_calendar_worker_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 order by created_at desc limit 1' into worker_secret using 'snote_google_calendar_worker_secret';
  if worker_url is distinct from 'https://rmlycycleuscfqywbihj.supabase.co/functions/v1/google-calendar-sync/worker' or worker_secret is null or length(worker_secret)<32 then raise exception 'GCAL_DISPATCH_NOT_CONFIGURED' using errcode='22023';end if;
 end if;
 execute 'select jobid from cron.job where jobname=$1' into jid using 'snote-google-calendar-sync';
 if jid is null then execute 'select cron.schedule($1,$2,$3)' into jid using 'snote-google-calendar-sync','*/5 * * * *','select snote_google_calendar_private.dispatch();';end if;
 execute 'select cron.alter_job($1,active:=$2)' using jid,p_enabled;
 return jsonb_build_object('configured',true,'enabled',p_enabled,'jobId',jid,'interval','*/5 * * * *');
end$$;

revoke all on all functions in schema snote_google_calendar_private from public,anon,authenticated,service_role;
revoke all on function public.snote_google_calendar_v1(uuid,text,jsonb),public.snote_google_calendar_worker_v1(text,jsonb),public.snote_schedule_list_v3(uuid,text),public.snote_schedule_save_v3(uuid,jsonb,integer),public.snote_schedule_exception_v3(uuid,uuid,text,jsonb,integer,boolean),public.snote_schedule_delete_v3(uuid,uuid,integer),public.snote_google_calendar_configure_cron(boolean) from public,anon,authenticated,service_role;
grant usage on schema snote_google_calendar_private to authenticated,service_role;
grant execute on function snote_google_calendar_private.user_api(uuid,text,jsonb),snote_google_calendar_private.list_v3(uuid,text),snote_google_calendar_private.save_v3(uuid,jsonb,integer),snote_google_calendar_private.exception_v3(uuid,uuid,text,jsonb,integer,boolean),snote_google_calendar_private.delete_v3(uuid,uuid,integer),public.snote_google_calendar_v1(uuid,text,jsonb),public.snote_schedule_list_v3(uuid,text),public.snote_schedule_save_v3(uuid,jsonb,integer),public.snote_schedule_exception_v3(uuid,uuid,text,jsonb,integer,boolean),public.snote_schedule_delete_v3(uuid,uuid,integer) to authenticated;
grant execute on function snote_google_calendar_private.worker_api(text,jsonb),public.snote_google_calendar_worker_v1(text,jsonb) to service_role;
-- Inert initial cron, even when Vault was populated before this migration.
do $cron$ begin if to_regnamespace('cron') is not null then perform public.snote_google_calendar_configure_cron(false);end if;end $cron$;
notify pgrst,'reload schema';
commit;
