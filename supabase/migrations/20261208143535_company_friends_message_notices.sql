begin;

alter table snote_social_private.friendships add column is_automatic boolean not null default false;
create table snote_social_private.notices(
 id uuid primary key default gen_random_uuid(),
 position bigint generated always as identity unique,
 user_id uuid not null references auth.users(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 message_id uuid not null references snote_social_private.messages(id) on delete cascade,
 created_at timestamptz not null,
 unique(user_id,message_id)
);
create index social_notice_user_position_idx on snote_social_private.notices(user_id,position);
create index social_notice_sender_idx on snote_social_private.notices(sender_id);
create index social_notice_message_idx on snote_social_private.notices(message_id);
alter table snote_social_private.notices enable row level security;
revoke all on snote_social_private.notices from public,anon,authenticated,service_role;
revoke all on sequence snote_social_private.notices_position_seq from public,anon,authenticated,service_role;

create function snote_social_private.same_company(p_first uuid,p_second uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_first<>p_second and snote_social_private.active_user(p_first) and snote_social_private.active_user(p_second)
 and exists(select 1 from public.zc_members a join public.zc_members b on b.company_id=a.company_id
  where a.user_id=p_first and b.user_id=p_second and a.active is true and b.active is true
   and a.role in('admin','dealer','accountant') and b.role in('admin','dealer','accountant'));
$$;
create function snote_social_private.effective_friend(p_first uuid,p_second uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_first<>p_second and snote_social_private.active_user(p_first) and snote_social_private.active_user(p_second)
 and (snote_social_private.same_company(p_first,p_second) or exists(select 1 from snote_social_private.friendships f
  where f.user_low=least(p_first,p_second) and f.user_high=greatest(p_first,p_second) and f.state='accepted' and not f.is_automatic));
$$;
create function snote_social_private.profile_v2(p_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select snote_social_private.profile(p_user)||jsonb_build_object('canReceiveVehicleShare',exists(
  select 1 from public.zc_members where user_id=p_user and active is true and role in('dealer','admin')));
$$;
create function snote_social_private.contact_preview(p_row snote_social_private.messages)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select snote_social_private.message_json(p_row)||jsonb_build_object('body',left(regexp_replace(p_row.body,'^[[:space:]]+',''),120),'isPreview',true);
$$;
create function snote_social_private.record_notice()
returns trigger language plpgsql security definer set search_path='' as $$
declare f snote_social_private.friendships;recipient uuid;
begin
 select * into f from snote_social_private.friendships where id=new.pair_id;
 if new.sender_id not in(f.user_low,f.user_high) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
 recipient:=case when f.user_low=new.sender_id then f.user_high else f.user_low end;
 if not snote_social_private.effective_friend(new.sender_id,recipient) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
 insert into snote_social_private.notices(user_id,sender_id,message_id,created_at) values(recipient,new.sender_id,new.id,new.created_at);
 return new;
end;$$;
create trigger social_message_notice after insert on snote_social_private.messages for each row execute function snote_social_private.record_notice();

create function snote_social_private.api_v2(
 p_action text,p_peer uuid,p_pair uuid,p_version integer,p_login_id text,
 p_client_id uuid,p_body text,p_before bigint,p_read_to bigint,p_include_company boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 v_actor uuid:=auth.uid();v_company uuid;v_ack jsonb;v_result jsonb;v_target uuid;v_pair snote_social_private.friendships;
 v_message snote_social_private.messages;v_body text;v_units bigint;v_controls boolean;v_old_read bigint;v_next bigint;
 v_items jsonb;v_more boolean;v_unread integer;v_incoming integer;v_already boolean:=false;v_coworker boolean;
begin
 if not coalesce(snote_social_private.can_receive(),false) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 select company_id into v_company from public.zc_members where user_id=v_actor and active is true and role in('dealer','admin','accountant');
 v_ack:=jsonb_build_object('actorId',v_actor,'companyId',v_company);
 if p_include_company is null or p_action is null or p_action not in('summary','snapshot','request','accept','decline','cancel','remove','history','send','read') then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 if p_action in('summary','snapshot') then
  if p_peer is not null or p_pair is not null or p_version is not null or p_login_id is not null or p_client_id is not null or p_body is not null or p_before is not null or p_read_to is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  insert into public.snote_social_wake(user_id,revision) values(v_actor,0) on conflict do nothing;
  select count(*)::integer into v_incoming from snote_social_private.friendships f
   where v_actor in(f.user_low,f.user_high) and f.state='pending' and not f.is_automatic and f.requested_by<>v_actor
   and snote_social_private.active_user(case when f.user_low=v_actor then f.user_high else f.user_low end)
   and (not p_include_company or not snote_social_private.same_company(v_actor,case when f.user_low=v_actor then f.user_high else f.user_low end));
  select least(count(*),2147483647)::integer into v_unread from snote_social_private.messages m
   join snote_social_private.friendships f on f.id=m.pair_id left join snote_social_private.reads r on r.pair_id=f.id and r.user_id=v_actor
   where v_actor in(f.user_low,f.user_high) and m.sender_id<>v_actor and m.seq>coalesce(r.last_seq,0)
   and (case when p_include_company then snote_social_private.effective_friend(v_actor,m.sender_id)
    else f.state='accepted' and not f.is_automatic and snote_social_private.active_user(m.sender_id) end);
  if p_action='summary' then
   if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
   return v_ack||jsonb_build_object('incomingCount',v_incoming,'unreadCount',v_unread);
  end if;
  if p_include_company and (select count(*) from public.zc_members where company_id=v_company and user_id<>v_actor and active is true and role in('dealer','admin','accountant'))>1000 then raise exception 'SOCIAL_LIMIT';end if;
  with manual as(select x.*,case when user_low=v_actor then user_high else user_low end peer
    from snote_social_private.friendships x where v_actor in(user_low,user_high) and not is_automatic),
  peers as(select peer from manual where state='accepted' and snote_social_private.active_user(peer)
    union select m.user_id from public.zc_members m where p_include_company and m.company_id=v_company and m.user_id<>v_actor
      and m.active is true and m.role in('dealer','admin','accountant') and snote_social_private.active_user(m.user_id) and snote_social_private.same_company(v_actor,m.user_id)),
  contacts as(select p.peer,f.id,f.version,coalesce(f.requested_at,m.joined_at,'1970-01-01 00:00:00+00'::timestamptz) created_at,
    p_include_company and snote_social_private.same_company(v_actor,p.peer) coworker
    from peers p left join snote_social_private.friendships f on f.user_low=least(v_actor,p.peer) and f.user_high=greatest(v_actor,p.peer)
    join public.zc_members m on m.user_id=p.peer and m.active is true),
  pending as(select * from manual where state='pending' and snote_social_private.active_user(peer)
    and (not p_include_company or not snote_social_private.same_company(v_actor,peer)))
  select jsonb_build_object('self',case when p_include_company then snote_social_private.profile_v2(v_actor) else snote_social_private.profile(v_actor) end,
   'friends',coalesce((select jsonb_agg((case when p_include_company then snote_social_private.profile_v2(peer) else snote_social_private.profile(peer) end)
     ||jsonb_build_object('pairId',id,'version',version,'createdAt',created_at)
     ||case when p_include_company then jsonb_build_object('isCompanyFriend',coworker,'canRemove',not coworker) else '{}'::jsonb end
     order by coworker desc,created_at desc,peer) from contacts),'[]'),
   'incoming',coalesce((select jsonb_agg(jsonb_build_object('id',id,'peer',case when p_include_company then snote_social_private.profile_v2(peer) else snote_social_private.profile(peer) end,'version',version,'createdAt',requested_at) order by requested_at desc,id) from pending where requested_by<>v_actor),'[]'),
   'outgoing',coalesce((select jsonb_agg(jsonb_build_object('id',id,'peer',case when p_include_company then snote_social_private.profile_v2(peer) else snote_social_private.profile(peer) end,'version',version,'createdAt',requested_at) order by requested_at desc,id) from pending where requested_by=v_actor),'[]'),
   'conversations',coalesce((select jsonb_agg(jsonb_build_object('friendId',f.peer,'pairId',f.id,
      'lastMessage',(select case when p_include_company then snote_social_private.contact_preview(m) else snote_social_private.message_json(m) end from snote_social_private.messages m where m.pair_id=f.id order by m.seq desc limit 1),
      'unreadCount',(select least(count(*),2147483647)::integer from snote_social_private.messages m where m.pair_id=f.id and m.sender_id<>v_actor and m.seq>coalesce(r.last_seq,0)),
      'lastReadSeq',coalesce(r.last_seq,0)::text) order by f.created_at desc,f.peer)
     from contacts f left join snote_social_private.reads r on r.pair_id=f.id and r.user_id=v_actor),'[]'),
   'incomingCount',v_incoming,'unreadCount',v_unread) into v_result;
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  return v_ack||v_result;
 end if;

 if p_action='request' then
  if p_login_id is null or length(btrim(p_login_id)) not between 3 and 320 or btrim(p_login_id)!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
   or p_peer is not null or p_pair is not null or p_version is not null or p_client_id is not null or p_body is not null or p_before is not null or p_read_to is not null then raise exception 'INVALID_LOGIN_ID' using errcode='22023';end if;
  select case when count(*)=1 then min(u.id::text)::uuid end into v_target from auth.users u where lower(u.email)=lower(btrim(p_login_id)) and snote_social_private.active_user(u.id);
  if v_target is null then raise exception 'USER_NOT_FOUND' using errcode='22023';end if;
  if v_target=v_actor then raise exception 'SELF_REQUEST' using errcode='22023';end if;
  perform snote_social_private.lock_users(v_actor,v_target);
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  if not snote_social_private.active_user(v_target) then raise exception 'USER_NOT_FOUND' using errcode='22023';end if;
  v_coworker:=snote_social_private.same_company(v_actor,v_target);
  select * into v_pair from snote_social_private.friendships where user_low=least(v_actor,v_target) and user_high=greatest(v_actor,v_target) for update;
  if p_include_company and v_coworker then
   if not found then
    insert into snote_social_private.friendships(user_low,user_high,requested_by,state,is_automatic) values(least(v_actor,v_target),greatest(v_actor,v_target),v_actor,'accepted',true) returning * into v_pair;
    perform snote_social_private.touch(v_actor,v_target);
   else v_already:=true;end if;
   return v_ack||jsonb_build_object('ok',true,'pairId',v_pair.id,'version',v_pair.version,'state','accepted','alreadyProcessed',v_already,'isCompanyFriend',true);
  end if;
  if found and not v_pair.is_automatic and (v_pair.state='accepted' or v_pair.state='pending' and v_pair.requested_by=v_actor) then v_already:=true;
  else
   perform snote_social_private.rate(v_actor,'request');
   if v_pair.id is null or v_pair.state='removed' or v_pair.is_automatic then
    if exists(select 1 from(select unnest(array[v_actor,v_target]) u) x where (select count(*) from snote_social_private.friendships f where x.u in(f.user_low,f.user_high) and not f.is_automatic and f.state in('pending','accepted'))>=200) then raise exception 'SOCIAL_LIMIT';end if;
    if v_pair.id is null then insert into snote_social_private.friendships(user_low,user_high,requested_by,state) values(least(v_actor,v_target),greatest(v_actor,v_target),v_actor,'pending') returning * into v_pair;
    else
     if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
     update snote_social_private.friendships set state='pending',is_automatic=false,version=version+1,requested_by=v_actor,requested_at=clock_timestamp(),updated_at=clock_timestamp(),closed_by=null,closed_action=null where id=v_pair.id returning * into v_pair;
    end if;
   else
    if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
    update snote_social_private.friendships set state='accepted',version=version+1,updated_at=clock_timestamp(),closed_by=null,closed_action=null where id=v_pair.id returning * into v_pair;
   end if;
   perform snote_social_private.touch(v_actor,v_target);
  end if;
  return v_ack||jsonb_build_object('ok',true,'pairId',v_pair.id,'version',v_pair.version,'state',v_pair.state,'alreadyProcessed',v_already);
 end if;

 if p_action in('accept','decline','cancel','remove') then
  if p_pair is null or p_version is null or p_version<1 or p_login_id is not null or p_client_id is not null or p_body is not null or p_before is not null or p_read_to is not null or p_action<>'remove' and p_peer is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  select * into v_pair from snote_social_private.friendships where id=p_pair and v_actor in(user_low,user_high);
  if not found then raise exception 'NOT_FRIEND' using errcode='42501';end if;
  v_target:=case when v_pair.user_low=v_actor then v_pair.user_high else v_pair.user_low end;
  if p_action='remove' and p_peer is distinct from v_target then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  perform snote_social_private.lock_users(v_actor,v_target);
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  select * into v_pair from snote_social_private.friendships where id=p_pair for update;
  if snote_social_private.same_company(v_actor,v_target) and (p_include_company or p_action='remove') then raise exception 'COMPANY_FRIEND' using errcode='22023';end if;
  if v_pair.is_automatic then raise exception 'NOT_FRIEND' using errcode='42501';end if;
  if p_action in('accept','decline') and v_pair.requested_by=v_actor or p_action='cancel' and v_pair.requested_by<>v_actor then raise exception 'NOT_FRIEND' using errcode='42501';end if;
  if v_pair.version=p_version::bigint+1 and ((p_action='accept' and v_pair.state='accepted') or (v_pair.state='removed' and v_pair.closed_by=v_actor and v_pair.closed_action=p_action)) then v_already:=true;
  else
   if v_pair.version<>p_version or (p_action='remove' and v_pair.state<>'accepted') or (p_action<>'remove' and v_pair.state<>'pending') then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
   if p_action='accept' and not snote_social_private.active_user(v_target) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
   if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
   update snote_social_private.friendships set state=case when p_action='accept' then 'accepted' else 'removed' end,version=version+1,updated_at=clock_timestamp(),closed_by=case when p_action='accept' then null else v_actor end,closed_action=case when p_action='accept' then null else p_action end where id=v_pair.id returning * into v_pair;
   perform snote_social_private.touch(v_actor,v_target);
  end if;
  return v_ack||jsonb_build_object('ok',true,'pairId',v_pair.id,'version',v_pair.version,'state',v_pair.state,'alreadyProcessed',v_already);
 end if;

 if p_peer is null or p_peer=v_actor or p_pair is not null or p_version is not null or p_login_id is not null or p_action<>'send' and (p_client_id is not null or p_body is not null) or p_action<>'history' and p_before is not null or p_action<>'read' and p_read_to is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 -- History may lazily create a company-only pair; it follows the same lock
 -- order as send/read and never creates wake rows before both user locks.
 perform snote_social_private.lock_users(v_actor,p_peer);
 if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 if not snote_social_private.effective_friend(v_actor,p_peer) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
 select * into v_pair from snote_social_private.friendships where user_low=least(v_actor,p_peer) and user_high=greatest(v_actor,p_peer);
 if not found then
  insert into snote_social_private.friendships(user_low,user_high,requested_by,state,is_automatic) values(least(v_actor,p_peer),greatest(v_actor,p_peer),v_actor,'accepted',true) returning * into v_pair;
  perform snote_social_private.touch(v_actor,p_peer);
 end if;
 v_ack:=v_ack||jsonb_build_object('peerId',p_peer,'pairId',v_pair.id);
 select last_seq into v_old_read from snote_social_private.reads where pair_id=v_pair.id and user_id=v_actor;v_old_read:=coalesce(v_old_read,0);
 if p_action='history' then
  if p_before is not null and (p_before<1 or p_before>9007199254740991) then raise exception 'INVALID_CURSOR' using errcode='22023';end if;
  with recent as(select m.* from snote_social_private.messages m where m.pair_id=v_pair.id and (p_before is null or m.seq<p_before) order by m.seq desc limit 50)
   select coalesce(jsonb_agg(snote_social_private.message_json(recent) order by seq),'[]'),min(seq) into v_items,v_next from recent;
  select exists(select 1 from snote_social_private.messages where pair_id=v_pair.id and seq<v_next) into v_more;
  return v_ack||jsonb_build_object('items',v_items,'hasMore',v_more,'nextBefore',case when v_more then v_next::text else null end,'lastReadSeq',v_old_read::text);
 elsif p_action='read' then
  if p_read_to is null or p_read_to<0 or p_read_to>v_pair.last_seq then raise exception 'INVALID_CURSOR' using errcode='22023';end if;
  if p_read_to>v_old_read then
   insert into snote_social_private.reads(pair_id,user_id,last_seq) values(v_pair.id,v_actor,p_read_to) on conflict(pair_id,user_id) do update set last_seq=greatest(reads.last_seq,excluded.last_seq);
   v_old_read:=p_read_to;perform snote_social_private.touch(v_actor);
  end if;
  return v_ack||jsonb_build_object('lastReadSeq',v_old_read::text);
 end if;
 if p_client_id is null or p_body is null or octet_length(p_body)>16000 then raise exception 'INVALID_MESSAGE' using errcode='22023';end if;
 v_body:=replace(replace(p_body,E'\r\n',E'\n'),E'\r',E'\n');
 select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),coalesce(bool_or(ascii(ch) between 1 and 8 or ascii(ch) in(11,12,127) or ascii(ch) between 14 and 31),false) into v_units,v_controls from regexp_split_to_table(v_body,'') as chars(ch) where ch<>'';
 if v_units not between 1 and 4000 or v_controls or v_body!~'[^[:space:]]' then raise exception 'INVALID_MESSAGE' using errcode='22023';end if;
 select * into v_message from snote_social_private.messages where sender_id=v_actor and client_id=p_client_id;
 if found then
  if v_message.pair_id<>v_pair.id or v_message.body<>v_body then raise exception 'CLIENT_ID_REUSED' using errcode='22023';end if;
  v_already:=true;
 else
  perform snote_social_private.rate(v_actor,'send');if v_pair.last_seq=9007199254740991 then raise exception 'SOCIAL_LIMIT';end if;
  insert into snote_social_private.messages(pair_id,seq,sender_id,client_id,body) values(v_pair.id,v_pair.last_seq+1,v_actor,p_client_id,v_body) returning * into v_message;
  update snote_social_private.friendships set last_seq=v_message.seq,updated_at=clock_timestamp() where id=v_pair.id;
  perform snote_social_private.touch(v_actor,p_peer);
 end if;
 return v_ack||jsonb_build_object('message',snote_social_private.message_json(v_message),'alreadyProcessed',v_already);
end;$$;

create function snote_social_private.notices(p_cursor uuid,p_baseline boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=auth.uid();company uuid;ack jsonb;start_position bigint:=0;last_position bigint;next_cursor uuid;items jsonb;more boolean;
begin
 if not coalesce(snote_social_private.can_receive(),false) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 if p_baseline is null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 select company_id into company from public.zc_members where user_id=a and active is true and role in('dealer','admin','accountant');
 ack:=jsonb_build_object('actorId',a,'companyId',company);
 if p_baseline then
  select id into next_cursor from snote_social_private.notices where user_id=a order by position desc limit 1;
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=a and company_id=company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  return ack||jsonb_build_object('cursor',next_cursor,'items','[]'::jsonb,'hasMore',false);
 end if;
 if p_cursor is not null then
  select position into start_position from snote_social_private.notices where id=p_cursor and user_id=a;
  if not found then raise exception 'INVALID_CURSOR' using errcode='22023';end if;
 end if;
 with page as(select n.* from snote_social_private.notices n where n.user_id=a and n.position>start_position order by n.position limit 50)
  select max(position),(array_agg(id order by position desc))[1] into last_position,next_cursor from page;
 if last_position is null then
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=a and company_id=company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  return ack||jsonb_build_object('cursor',p_cursor,'items','[]'::jsonb,'hasMore',false);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'messageId',n.message_id,'senderId',n.sender_id,
    'senderName',snote_social_private.profile(n.sender_id)->>'name','seq',m.seq::text,'createdAt',n.created_at) order by n.position),'[]') into items
  from snote_social_private.notices n join snote_social_private.messages m on m.id=n.message_id
   left join snote_social_private.reads r on r.pair_id=m.pair_id and r.user_id=a
  where n.user_id=a and n.position>start_position and n.position<=last_position and m.seq>coalesce(r.last_seq,0) and snote_social_private.effective_friend(a,n.sender_id);
 select exists(select 1 from snote_social_private.notices where user_id=a and position>last_position) into more;
 if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=a and company_id=company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 return ack||jsonb_build_object('cursor',next_cursor,'items',items,'hasMore',more);
end;$$;

-- Keep old cached clients' manual-only, non-null pair snapshot contract. Both
-- endpoints share authorization, so v1 cannot revive an ex-coworker auto pair.
create or replace function snote_social_private.api(p_action text,p_peer uuid,p_pair uuid,p_version integer,p_login_id text,p_client_id uuid,p_body text,p_before bigint,p_read_to bigint)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select snote_social_private.api_v2(p_action,p_peer,p_pair,p_version,p_login_id,p_client_id,p_body,p_before,p_read_to,false);
$$;
create function public.snote_social_v2(p_action text,p_peer uuid default null,p_pair uuid default null,p_version integer default null,p_login_id text default null,p_client_id uuid default null,p_body text default null,p_before bigint default null,p_read_to bigint default null)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select snote_social_private.api_v2(p_action,p_peer,p_pair,p_version,p_login_id,p_client_id,p_body,p_before,p_read_to,true);
$$;
create function public.snote_social_notices_v1(p_cursor uuid default null,p_baseline boolean default false)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select snote_social_private.notices(p_cursor,p_baseline);
$$;
revoke all on function snote_social_private.same_company(uuid,uuid),snote_social_private.effective_friend(uuid,uuid),snote_social_private.profile_v2(uuid),snote_social_private.contact_preview(snote_social_private.messages),snote_social_private.record_notice() from public,anon,authenticated,service_role;
revoke all on function snote_social_private.api_v2(text,uuid,uuid,integer,text,uuid,text,bigint,bigint,boolean),snote_social_private.notices(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function snote_social_private.api_v2(text,uuid,uuid,integer,text,uuid,text,bigint,bigint,boolean),snote_social_private.notices(uuid,boolean) to authenticated;
revoke all on function public.snote_social_v2(text,uuid,uuid,integer,text,uuid,text,bigint,bigint),public.snote_social_notices_v1(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.snote_social_v2(text,uuid,uuid,integer,text,uuid,text,bigint,bigint),public.snote_social_notices_v1(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
