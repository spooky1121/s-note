begin;

-- Peer/request state errors must not revoke a still-valid actor's whole inbox.
-- Keep every actor/auth/company, consent, participant, lock and CAS check intact.
create or replace function snote_social_private.api(
 p_action text,p_peer uuid,p_pair uuid,p_version integer,p_login_id text,
 p_client_id uuid,p_body text,p_before bigint,p_read_to bigint)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 v_actor uuid:=auth.uid();v_company uuid;v_ack jsonb;v_result jsonb;v_target uuid;v_pair snote_social_private.friendships;
 v_message snote_social_private.messages;v_body text;v_units bigint;v_controls boolean;v_old_read bigint;v_next bigint;
 v_items jsonb;v_more boolean;v_unread integer;v_incoming integer;v_already boolean:=false;
begin
 if not coalesce(snote_social_private.can_receive(),false) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 select company_id into v_company from public.zc_members where user_id=v_actor and active is true and role in('dealer','admin','accountant');
 v_ack:=jsonb_build_object('actorId',v_actor,'companyId',v_company);
 if p_action is null or p_action not in('summary','snapshot','request','accept','decline','cancel','remove','history','send','read') then
  raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 if p_action in('summary','snapshot') then
  if p_peer is not null or p_pair is not null or p_version is not null or p_login_id is not null or p_client_id is not null or p_body is not null or p_before is not null or p_read_to is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  -- Read branches acquire only this actor's wake row. Mutations must acquire
  -- both user locks before touching either wake row, including first creation.
  insert into public.snote_social_wake(user_id,revision) values(v_actor,0) on conflict do nothing;
  select count(*)::integer into v_incoming from snote_social_private.friendships f
   where v_actor in(f.user_low,f.user_high) and f.state='pending' and f.requested_by<>v_actor
   and snote_social_private.active_user(case when f.user_low=v_actor then f.user_high else f.user_low end);
  select least(count(*),2147483647)::integer into v_unread from snote_social_private.messages m
   join snote_social_private.friendships f on f.id=m.pair_id
   left join snote_social_private.reads r on r.pair_id=f.id and r.user_id=v_actor
   where f.state='accepted' and v_actor in(f.user_low,f.user_high) and m.sender_id<>v_actor and m.seq>coalesce(r.last_seq,0)
   and snote_social_private.active_user(case when f.user_low=v_actor then f.user_high else f.user_low end);
  if p_action='summary' then return v_ack||jsonb_build_object('incomingCount',v_incoming,'unreadCount',v_unread);end if;
  with f as(select x.*,case when user_low=v_actor then user_high else user_low end peer
   from snote_social_private.friendships x where v_actor in(user_low,user_high) and state<>'removed'),
  visible as(select * from f where snote_social_private.active_user(peer))
  select jsonb_build_object('self',snote_social_private.profile(v_actor),
   'friends',coalesce((select jsonb_agg(snote_social_private.profile(peer)||jsonb_build_object('pairId',id,'version',version,'createdAt',requested_at) order by requested_at desc,id) from visible where state='accepted'),'[]'),
   'incoming',coalesce((select jsonb_agg(jsonb_build_object('id',id,'peer',snote_social_private.profile(peer),'version',version,'createdAt',requested_at) order by requested_at desc,id) from visible where state='pending' and requested_by<>v_actor),'[]'),
   'outgoing',coalesce((select jsonb_agg(jsonb_build_object('id',id,'peer',snote_social_private.profile(peer),'version',version,'createdAt',requested_at) order by requested_at desc,id) from visible where state='pending' and requested_by=v_actor),'[]'),
   'conversations',coalesce((select jsonb_agg(jsonb_build_object('friendId',f.peer,'pairId',f.id,
     'lastMessage',(select snote_social_private.message_json(m) from snote_social_private.messages m where m.pair_id=f.id order by m.seq desc limit 1),
     'unreadCount',(select least(count(*),2147483647)::integer from snote_social_private.messages m where m.pair_id=f.id and m.sender_id<>v_actor and m.seq>coalesce(r.last_seq,0)),
     'lastReadSeq',coalesce(r.last_seq,0)::text) order by f.updated_at desc,f.id)
    from visible f left join snote_social_private.reads r on r.pair_id=f.id and r.user_id=v_actor where f.state='accepted'),'[]'),
   'incomingCount',v_incoming,'unreadCount',v_unread) into v_result;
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
  select * into v_pair from snote_social_private.friendships where user_low=least(v_actor,v_target) and user_high=greatest(v_actor,v_target) for update;
  if found and (v_pair.state='accepted' or v_pair.state='pending' and v_pair.requested_by=v_actor) then v_already:=true;
  else
   perform snote_social_private.rate(v_actor,'request');
   if v_pair.id is null or v_pair.state='removed' then
    if exists(select 1 from(select unnest(array[v_actor,v_target]) u) x where (select count(*) from snote_social_private.friendships f where x.u in(f.user_low,f.user_high) and f.state in('pending','accepted'))>=200) then raise exception 'SOCIAL_LIMIT';end if;
    if v_pair.id is null then
     insert into snote_social_private.friendships(user_low,user_high,requested_by,state) values(least(v_actor,v_target),greatest(v_actor,v_target),v_actor,'pending') returning * into v_pair;
    else
     if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
     update snote_social_private.friendships set state='pending',version=version+1,requested_by=v_actor,requested_at=clock_timestamp(),updated_at=clock_timestamp(),closed_by=null,closed_action=null where id=v_pair.id returning * into v_pair;
    end if;
   else
    -- Both exact-ID requests express consent; the reciprocal request accepts.
    if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
    update snote_social_private.friendships set state='accepted',version=version+1,updated_at=clock_timestamp(),closed_by=null,closed_action=null where id=v_pair.id returning * into v_pair;
   end if;
   perform snote_social_private.touch(v_actor,v_target);
  end if;
  return v_ack||jsonb_build_object('ok',true,'pairId',v_pair.id,'version',v_pair.version,'state',v_pair.state,'alreadyProcessed',v_already);
 end if;

 if p_action in('accept','decline','cancel','remove') then
  if p_pair is null or p_version is null or p_version<1 or p_login_id is not null or p_client_id is not null or p_body is not null or p_before is not null or p_read_to is not null
   or p_action<>'remove' and p_peer is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  select * into v_pair from snote_social_private.friendships where id=p_pair and v_actor in(user_low,user_high);
  if not found then raise exception 'NOT_FRIEND' using errcode='42501';end if;
  v_target:=case when v_pair.user_low=v_actor then v_pair.user_high else v_pair.user_low end;
  if p_action='remove' and p_peer is distinct from v_target then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  perform snote_social_private.lock_users(v_actor,v_target);
  if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
  select * into v_pair from snote_social_private.friendships where id=p_pair for update;
  if p_action in('accept','decline') and v_pair.requested_by=v_actor or p_action='cancel' and v_pair.requested_by<>v_actor then raise exception 'NOT_FRIEND' using errcode='42501';end if;
  if v_pair.version=p_version::bigint+1 and ((p_action='accept' and v_pair.state='accepted') or (v_pair.state='removed' and v_pair.closed_by=v_actor and v_pair.closed_action=p_action)) then v_already:=true;
  else
   if v_pair.version<>p_version or (p_action='remove' and v_pair.state<>'accepted') or (p_action<>'remove' and v_pair.state<>'pending') then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
   if p_action='accept' and not snote_social_private.active_user(v_target) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
   if v_pair.version=2147483647 then raise exception 'SOCIAL_LIMIT';end if;
   update snote_social_private.friendships set state=case when p_action='accept' then 'accepted' else 'removed' end,
    version=version+1,updated_at=clock_timestamp(),closed_by=case when p_action='accept' then null else v_actor end,
    closed_action=case when p_action='accept' then null else p_action end where id=v_pair.id returning * into v_pair;
   perform snote_social_private.touch(v_actor,v_target);
  end if;
  return v_ack||jsonb_build_object('ok',true,'pairId',v_pair.id,'version',v_pair.version,'state',v_pair.state,'alreadyProcessed',v_already);
 end if;

 if p_peer is null or p_peer=v_actor or p_pair is not null or p_version is not null or p_login_id is not null
  or p_action<>'send' and (p_client_id is not null or p_body is not null)
  or p_action<>'history' and p_before is not null or p_action<>'read' and p_read_to is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 if p_action in('send','read') then perform snote_social_private.lock_users(v_actor,p_peer);end if;
 if not coalesce(snote_social_private.can_receive(),false) or not exists(select 1 from public.zc_members where user_id=v_actor and company_id=v_company and active is true) then raise exception 'SOCIAL_FORBIDDEN' using errcode='42501';end if;
 select * into v_pair from snote_social_private.friendships where user_low=least(v_actor,p_peer) and user_high=greatest(v_actor,p_peer) and state='accepted';
 if not found or not snote_social_private.active_user(p_peer) then raise exception 'NOT_FRIEND' using errcode='42501';end if;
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
   insert into snote_social_private.reads(pair_id,user_id,last_seq) values(v_pair.id,v_actor,p_read_to)
   on conflict(pair_id,user_id) do update set last_seq=greatest(reads.last_seq,excluded.last_seq);
   v_old_read:=p_read_to;perform snote_social_private.touch(v_actor);
  end if;
  return v_ack||jsonb_build_object('lastReadSeq',v_old_read::text);
 end if;
 if p_client_id is null or p_body is null or octet_length(p_body)>16000 then raise exception 'INVALID_MESSAGE' using errcode='22023';end if;
 v_body:=replace(replace(p_body,E'\r\n',E'\n'),E'\r',E'\n');
 select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),coalesce(bool_or(ascii(ch) between 1 and 8 or ascii(ch) in(11,12,127) or ascii(ch) between 14 and 31),false)
  into v_units,v_controls from regexp_split_to_table(v_body,'') as chars(ch) where ch<>'';
 if v_units not between 1 and 4000 or v_controls or v_body!~'[^[:space:]]' then raise exception 'INVALID_MESSAGE' using errcode='22023';end if;
 select * into v_message from snote_social_private.messages where sender_id=v_actor and client_id=p_client_id;
 if found then
  if v_message.pair_id<>v_pair.id or v_message.body<>v_body then raise exception 'CLIENT_ID_REUSED' using errcode='22023';end if;
  v_already:=true;
 else
  perform snote_social_private.rate(v_actor,'send');
  if v_pair.last_seq=9007199254740991 then raise exception 'SOCIAL_LIMIT';end if;
  insert into snote_social_private.messages(pair_id,seq,sender_id,client_id,body) values(v_pair.id,v_pair.last_seq+1,v_actor,p_client_id,v_body) returning * into v_message;
  update snote_social_private.friendships set last_seq=v_message.seq,updated_at=clock_timestamp() where id=v_pair.id;
  perform snote_social_private.touch(v_actor,p_peer);
 end if;
 return v_ack||jsonb_build_object('message',snote_social_private.message_json(v_message),'alreadyProcessed',v_already);
end;$$;

notify pgrst,'reload schema';
commit;
