-- Roll back the frontend first (or disable the new live clients), then run this
-- transaction only if needed. Existing schedules, Google connections, mappings,
-- credentials, business records and legacy RPCs are retained unchanged.
-- This is a prepared operator artifact; it has not been executed.
begin;
drop trigger if exists snote_schedule_live_events on snote_schedule_private.events;
drop trigger if exists snote_schedule_live_details on snote_google_calendar_private.event_details;
drop trigger if exists snote_schedule_live_exceptions on snote_google_calendar_private.schedule_exceptions;
drop trigger if exists snote_schedule_live_instances on snote_google_calendar_private.instance_cache;
drop trigger if exists snote_schedule_live_ranges on snote_google_calendar_private.instance_ranges;
drop trigger if exists snote_schedule_live_overrides on snote_google_calendar_private.event_mappings;
drop trigger if exists snote_schedule_live_connections on snote_google_calendar_private.connections;
drop trigger if exists snote_google_calendar_released_job on snote_google_calendar_private.sync_queue;
drop policy if exists snote_schedule_live_owner_receive on realtime.messages;

create or replace function public.snote_schedule_list_v3(p_expected_company_id uuid,p_month text)
returns jsonb language sql security invoker set search_path='' as $$select snote_google_calendar_private.list_v3(p_expected_company_id,p_month);$$;
create or replace function snote_google_calendar_private.enqueue(p_connection uuid,p_reason text default 'sync',p_force boolean default false)
returns void language plpgsql set search_path='' as $$begin
 if not p_force and not exists(select 1 from snote_google_calendar_private.connections c where c.id=p_connection and c.enabled and c.status in('connected','error','conflict') and snote_google_calendar_private.active_member(c.company_id,c.owner_id)) then return;end if;
 insert into snote_google_calendar_private.sync_queue(connection_id,reason) values(p_connection,p_reason)
 on conflict(connection_id) do update set version=sync_queue.version+1,pending=true,reason=excluded.reason,due_at=case when sync_queue.pending and sync_queue.last_error_code is not null and sync_queue.due_at>clock_timestamp() then sync_queue.due_at else least(sync_queue.due_at,clock_timestamp()) end,updated_at=clock_timestamp();
end$$;

drop function if exists public.snote_schedule_live_status_v1(uuid);
drop function if exists snote_google_calendar_private.list_live_v3(uuid,text);
drop function if exists snote_google_calendar_private.dispatch_released_job();
drop function if exists snote_google_calendar_private.dispatch_nudge();
drop function if exists snote_schedule_private.live_changed();
drop function if exists snote_schedule_private.live_status(uuid);
drop function if exists snote_schedule_private.live_can_receive(text);
drop function if exists snote_schedule_private.live_touch(uuid,uuid);
drop function if exists snote_schedule_private.live_status_wake(uuid,uuid);
drop function if exists snote_schedule_private.live_payload(jsonb);
drop function if exists snote_schedule_private.live_details(jsonb);
drop table if exists snote_schedule_private.live_revisions;
notify pgrst,'reload schema';
commit;
