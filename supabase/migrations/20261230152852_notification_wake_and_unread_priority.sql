-- Personal refresh hints. The badge totals and private contents are still
-- obtained via the original, authorized vehicle and support RPCs.
begin;

create table if not exists public.snote_notification_wake (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision between 1 and 9007199254740991),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.snote_notification_wake enable row level security;
revoke all on public.snote_notification_wake from public, anon, authenticated, service_role;
grant select on public.snote_notification_wake to authenticated;
drop policy if exists notification_wake_self_read on public.snote_notification_wake;
create policy notification_wake_self_read on public.snote_notification_wake
  for select to authenticated
  using (user_id = (select auth.uid()) and (select snote_social_private.can_receive()));

-- Trigger callers retain their existing private write context. No new RPC,
-- definer privilege or externally callable helper is required.
-- A 100-message acknowledgement causes one change per recipient, not 100.
-- Keep a stable lock order for statements affecting more than one account.
create or replace function snote_private.notification_wake_touch(recipients uuid[])
returns void language sql volatile security invoker set search_path='' as $$
  insert into public.snote_notification_wake as w (user_id)
  select u.id
  from (select distinct user_id from unnest(recipients) as changed(user_id)) r
  join auth.users u on u.id=r.user_id
  order by u.id
  on conflict (user_id) do update
    set revision=case when w.revision < 9007199254740991 then w.revision+1 else 1 end,
        updated_at=clock_timestamp()
$$;
revoke all on function snote_private.notification_wake_touch(uuid[]) from public, anon, authenticated, service_role;

create or replace function snote_private.vehicle_notification_signal()
returns trigger language plpgsql security invoker set search_path='' as $$
declare recipients uuid[];
begin
  if tg_op='INSERT' then
    select array_agg(distinct recipient_id) into recipients from new_rows;
  elsif tg_op='DELETE' then
    select array_agg(distinct recipient_id) into recipients from old_rows;
  elsif tg_table_name='vehicle_shares' then
    -- Leaving an accepted share hides its change notifications in place.
    -- Pending replies already signal through the invitation read receipt.
    select array_agg(distinct o.recipient_id) into recipients
    from old_rows o join new_rows n using (invitation_id)
    where o.state='accepted' and n.state<>'accepted';
  else
    -- The read RPC uses coalesce and can match an already acknowledged row.
    -- Do not emit another change for that no-op, or for an empty statement.
    select array_agg(distinct target.user_id) into recipients
    from old_rows o join new_rows n using (id)
    cross join lateral (values (o.recipient_id),(n.recipient_id)) as target(user_id)
    where (o.read_at is null) <> (n.read_at is null)
       or o.recipient_id is distinct from n.recipient_id;
  end if;
  if recipients is not null then perform snote_private.notification_wake_touch(recipients); end if;
  return null;
end $$;
revoke all on function snote_private.vehicle_notification_signal() from public, anon, authenticated, service_role;

create or replace function snote_private.support_notification_signal()
returns trigger language plpgsql security invoker set search_path='' as $$
declare threads uuid[];
begin
  -- Replies change the count. A receipt on a user's question also refreshes
  -- the "확인됨" label in an open chat. The original user send stays silent.
  if tg_op='INSERT' then
    select array_agg(distinct conversation_id) into threads from new_rows where sender_kind='operator';
  elsif tg_op='DELETE' then
    select array_agg(distinct conversation_id) into threads from old_rows where sender_kind='operator';
  else
    select array_agg(distinct n.conversation_id) into threads
    from old_rows o join new_rows n using (id)
    where (n.sender_kind='operator' and o.user_read_at is distinct from n.user_read_at)
       or (n.sender_kind='user' and o.operator_read_at is distinct from n.operator_read_at);
  end if;
  if threads is not null then
    perform snote_private.notification_wake_touch(array(
      select user_id from snote_support_private.conversations where id=any(threads)
    ));
  end if;
  return null;
end $$;
revoke all on function snote_private.support_notification_signal() from public, anon, authenticated, service_role;

drop trigger if exists vehicle_notification_insert_signal on snote_private.vehicle_notifications;
create trigger vehicle_notification_insert_signal after insert on snote_private.vehicle_notifications
  referencing new table as new_rows for each statement execute function snote_private.vehicle_notification_signal();
drop trigger if exists vehicle_notification_update_signal on snote_private.vehicle_notifications;
create trigger vehicle_notification_update_signal after update on snote_private.vehicle_notifications
  referencing old table as old_rows new table as new_rows for each statement execute function snote_private.vehicle_notification_signal();
drop trigger if exists vehicle_notification_delete_signal on snote_private.vehicle_notifications;
create trigger vehicle_notification_delete_signal after delete on snote_private.vehicle_notifications
  referencing old table as old_rows for each statement execute function snote_private.vehicle_notification_signal();

-- Revocation and leave change vehicle_notification_visible() without
-- updating or deleting any of the recipient's notification rows.
drop trigger if exists vehicle_share_delete_signal on snote_private.vehicle_shares;
create trigger vehicle_share_delete_signal after delete on snote_private.vehicle_shares
  referencing old table as old_rows for each statement execute function snote_private.vehicle_notification_signal();
drop trigger if exists vehicle_share_update_signal on snote_private.vehicle_shares;
create trigger vehicle_share_update_signal after update on snote_private.vehicle_shares
  referencing old table as old_rows new table as new_rows for each statement execute function snote_private.vehicle_notification_signal();

drop trigger if exists support_notification_insert_signal on snote_support_private.messages;
create trigger support_notification_insert_signal after insert on snote_support_private.messages
  referencing new table as new_rows for each statement execute function snote_private.support_notification_signal();
drop trigger if exists support_notification_update_signal on snote_support_private.messages;
create trigger support_notification_update_signal after update on snote_support_private.messages
  referencing old table as old_rows new table as new_rows for each statement execute function snote_private.support_notification_signal();
drop trigger if exists support_notification_delete_signal on snote_support_private.messages;
create trigger support_notification_delete_signal after delete on snote_support_private.messages
  referencing old table as old_rows for each statement execute function snote_private.support_notification_signal();

do $$
begin
  if not exists (
    select from pg_catalog.pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='snote_notification_wake'
  ) then
    alter publication supabase_realtime add table public.snote_notification_wake;
  end if;
end $$;

-- Preserve the vehicle API and the visibility predicate. Select unread rows
-- before limiting to 100 so the next opening can reach older unread items.
create or replace function snote_private.vehicle_notifications(p_action text,p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=snote_private.share_actor();items jsonb;unread bigint;
begin
 if not exists(select 1 from public.zc_members where user_id=a and active and role in('dealer','admin')) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if p_action not in('summary','list','read') then raise exception 'INVALID_ACTION' using errcode='22023';end if;
 if p_action='read' then
  if coalesce(cardinality(p_ids),0)>100 then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  update snote_private.vehicle_notifications n set read_at=coalesce(read_at,clock_timestamp()) where n.recipient_id=a and n.id=any(p_ids) and snote_private.vehicle_notification_visible(n,a);
 end if;
 select count(*) into unread from snote_private.vehicle_notifications n where n.recipient_id=a and n.read_at is null and n.created_at>=now()-interval '90 days' and snote_private.vehicle_notification_visible(n,a);
 if p_action='list' then
  select coalesce(jsonb_agg(item order by unseen desc,created_at desc,id),'[]') into items from(
  select (n.read_at is null) as unseen,n.created_at,n.id,jsonb_build_object('id',n.id,'car',n.car_label,'actor',coalesce(m.display_name,'딜러'),'createdAt',n.created_at,'readAt',n.read_at,
   'changes',case when n.event_type='share_invitation' then '[]'::jsonb else n.changes end,'moneyUnit',n.money_unit,'eventType',n.event_type)
   ||case when n.event_type='share_invitation' then jsonb_build_object('invitation',jsonb_build_object('id',s.invitation_id,'version',s.version,'state',s.state,'companyId',s.company_id,'ownerId',s.owner_id,'carId',s.car_id,'permission',s.permission,'apiVersion',2)) else '{}'::jsonb end item
  from snote_private.vehicle_notifications n
  left join lateral(select actor_member.display_name from public.zc_members actor_member where actor_member.user_id=n.actor_id order by actor_member.active desc,(actor_member.company_id=n.company_id) desc,actor_member.company_id limit 1)m on true
  left join snote_private.vehicle_shares s on s.invitation_id=n.share_invitation_id
  where n.recipient_id=a and n.created_at>=now()-interval '90 days' and snote_private.vehicle_notification_visible(n,a)
  order by (n.read_at is null) desc,n.created_at desc,n.id limit 100)x;
 end if;
 return jsonb_build_object('unread',unread,'items',coalesce(items,'[]'));
end$$;

-- The badge never needs support message bodies or conversation metadata.
-- Authenticate the same pinned account and live session as user_messages.
create or replace function snote_support_private.user_unread(p_expected_company_id uuid, p_expected_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_member record; v_conversation uuid;
begin
  select * into strict v_member
  from snote_support_private.member(p_expected_company_id,p_expected_user_id);
  select id into v_conversation from snote_support_private.conversations
    where company_id=v_member.company_id and user_id=v_member.user_id;
  return pg_catalog.jsonb_build_object('unreadCount',snote_support_private.unread_for(v_conversation,false));
end $$;
create or replace function public.snote_support_unread(p_expected_company_id uuid, p_expected_user_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select snote_support_private.user_unread(p_expected_company_id,p_expected_user_id)
$$;
revoke all on function snote_support_private.user_unread(uuid,uuid), public.snote_support_unread(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function snote_support_private.user_unread(uuid,uuid), public.snote_support_unread(uuid,uuid)
  to authenticated;
notify pgrst, 'reload schema';
commit;
