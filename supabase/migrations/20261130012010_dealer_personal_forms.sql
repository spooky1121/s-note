-- Personal dealer form images have no vehicle, customer or company-admin scope.
-- Only the authenticated Pages service publishes immutable validated image bytes.
begin;
create schema if not exists snote_forms_private;
revoke all on schema snote_forms_private from public,anon,authenticated,service_role;
grant usage on schema snote_forms_private to authenticated,service_role;

create table if not exists snote_forms_private.requests(
 id uuid primary key,
 company_id uuid not null references public.zc_companies(id),
 actor_id uuid not null references auth.users(id),
 session_id uuid not null,
 action text not null check(action in('upload','delete')),
 fingerprint jsonb not null,
 result jsonb,
 created_at timestamptz not null default clock_timestamp()
);
create table if not exists snote_forms_private.files(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique references snote_forms_private.requests(id),
 company_id uuid not null references public.zc_companies(id),
 owner_id uuid not null references auth.users(id),
 title text not null check(char_length(title) between 1 and 120 and title=btrim(title) and title!~'[[:cntrl:]]'),
 filename text not null check(char_length(filename) between 1 and 180 and filename!~'[[:cntrl:]/\\]' and filename!~'^[[:space:]]*$'),
 mime_type text not null check(mime_type in('image/jpeg','image/png','image/webp')),
 file_size integer not null check(file_size between 1 and 5242880),
 sha256 text not null check(sha256~'^[a-f0-9]{64}$'),
 width integer not null check(width between 1 and 16384),
 height integer not null check(height between 1 and 16384),
 file_path text not null unique,
 revision integer not null default 1 check(revision in(1,2)),
 stage text not null default 'pending' check(stage in('pending','verified','active','orphan','deleting','deleted')),
 expires_at timestamptz not null default clock_timestamp()+interval'30 minutes',
 cleanup_token uuid,
 created_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz,
 check(width::bigint*height<=40000000),
 check((deleted_at is null and revision=1) or (deleted_at is not null and revision=2)),
 check(stage<>'active' or (deleted_at is null and revision=1)),
 check(file_path=company_id::text||'/'||owner_id::text||'/'||id::text||case mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end)
);
create index if not exists forms_requests_scope_created on snote_forms_private.requests(company_id,actor_id,created_at);
create index if not exists forms_requests_actor on snote_forms_private.requests(actor_id);
create index if not exists forms_files_company on snote_forms_private.files(company_id);
create index if not exists forms_files_scope_live on snote_forms_private.files(company_id,owner_id,created_at desc,id) where stage='active';
create index if not exists forms_files_scope_capacity on snote_forms_private.files(company_id,owner_id,stage,expires_at) where stage in('active','pending','verified');
create index if not exists forms_files_scope_cleanup on snote_forms_private.files(company_id,owner_id,expires_at,id) where stage in('pending','verified','orphan','deleting');
create index if not exists forms_files_owner on snote_forms_private.files(owner_id);
alter table snote_forms_private.requests enable row level security;
alter table snote_forms_private.files enable row level security;
revoke all on table snote_forms_private.requests,snote_forms_private.files from public,anon,authenticated,service_role;

do $bucket$ begin
 if exists(select 1 from storage.buckets where id='snote-dealer-forms' and (public or file_size_limit is distinct from 5242880 or allowed_mime_types is distinct from array['image/jpeg','image/png','image/webp'])) then raise exception 'FORMS_BUCKET_CONFLICT' using errcode='55000';end if;
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('snote-dealer-forms','snote-dealer-forms',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
end $bucket$;
drop policy if exists snote_forms_storage_guard on storage.objects;
create policy snote_forms_storage_guard on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'snote-dealer-forms') with check(bucket_id<>'snote-dealer-forms');

create or replace function snote_forms_private.actor(p_actor uuid,p_session uuid,p_company uuid)
returns void language plpgsql set search_path='' as $$
begin
 if p_actor is null or p_session is null or p_company is null then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 begin perform 1 from snote_operator_private.verified_session(p_actor,p_session);exception when insufficient_privilege then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end;
 perform 1 from public.zc_members m where m.user_id=p_actor and m.company_id=p_company and m.active and m.role in('admin','dealer') for share;
 if not found or exists(select 1 from snote_operator_private.operators o where o.user_id=p_actor) then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 perform 1 from public.zc_companies c where c.id=p_company and not exists(select 1 from snote_operator_private.company_state s where s.company_id=c.id and s.archived) for share;
 if not found then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
end$$;
create or replace function snote_forms_private.context(p_expected_company_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();s uuid;
begin
 if auth.jwt()->>'role' is distinct from 'authenticated' or auth.jwt()->>'is_anonymous'='true' or a is null then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 s:=snote_operator_private.claim_session();perform snote_forms_private.actor(a,s,p_expected_company_id);
 return jsonb_build_object('ok',true,'companyId',p_expected_company_id,'ownerId',a,'actorId',a,'sessionId',s);
end$$;
create or replace function snote_forms_private.document_value(p_file snote_forms_private.files)
returns jsonb language sql stable strict set search_path='' as $$
 select jsonb_build_object('id',p_file.id,'revision',p_file.revision,'title',p_file.title,'filename',p_file.filename,'mimeType',p_file.mime_type,'size',p_file.file_size,'createdAt',to_char(p_file.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
$$;
create or replace function snote_forms_private.retry_result(p_request snote_forms_private.requests)
returns jsonb language plpgsql stable set search_path='' as $$
declare f snote_forms_private.files;
begin
 if p_request.result is null then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 if p_request.action='upload' then
  select * into f from snote_forms_private.files x where x.request_id=p_request.id and x.company_id=p_request.company_id and x.owner_id=p_request.actor_id and x.stage='active' and x.revision=1;
  if not found or p_request.result->'document' is distinct from snote_forms_private.document_value(f) then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 else
  select * into f from snote_forms_private.files x where x.id=(p_request.fingerprint->>'id')::uuid and x.company_id=p_request.company_id and x.owner_id=p_request.actor_id and x.revision=2 and x.deleted_at is not null and x.stage in('orphan','deleting','deleted');
  if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 end if;
 return p_request.result||jsonb_build_object('duplicate',true);
end$$;
create or replace function snote_forms_private.action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid;fid uuid;expected integer;r snote_forms_private.requests;f snote_forms_private.files;o storage.objects;answer jsonb;ext text;token uuid;rows jsonb:='[]'::jsonb;key text;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 perform snote_forms_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'FORMS_INVALID' using errcode='22023';end if;
 -- A scope lock serializes reservations and capacity checks across live sessions.
 perform pg_advisory_xact_lock(hashtextextended('snote-forms:'||p_company::text||':'||p_actor::text,0));
 if p_action='list' then
  if p_payload<>'{}'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  select coalesce(jsonb_agg(snote_forms_private.document_value(x) order by x.created_at desc,x.id),'[]'::jsonb) into rows from snote_forms_private.files x where x.company_id=p_company and x.owner_id=p_actor and x.stage='active' and x.revision=1 and x.deleted_at is null;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'documents',rows);
 end if;
 if p_action='cleanup_claim' then
  if p_payload<>'{}'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  for f in select * from snote_forms_private.files x where x.company_id=p_company and x.owner_id=p_actor and x.stage in('pending','verified','orphan','deleting') and x.expires_at<=clock_timestamp() order by x.expires_at,x.id limit 5 for update skip locked loop
   token:=gen_random_uuid();update snote_forms_private.files set stage='deleting',cleanup_token=token,expires_at=clock_timestamp()+interval'5 minutes' where id=f.id;
   rows:=rows||jsonb_build_array(jsonb_build_object('fileId',f.id,'path',f.file_path,'token',token));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'files',rows);
 end if;
 if p_action='cleanup_finish' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['fileId','token','success']) or jsonb_typeof(p_payload->'success') is distinct from 'boolean' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin
   if jsonb_typeof(p_payload->'fileId') is distinct from 'string' or jsonb_typeof(p_payload->'token') is distinct from 'string' then raise exception 'invalid';end if;
   fid:=(p_payload->>'fileId')::uuid;token:=(p_payload->>'token')::uuid;
  exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  update snote_forms_private.files x set stage=case when (p_payload->>'success')::boolean then 'deleted' else 'orphan' end,cleanup_token=null,expires_at=clock_timestamp()+interval'5 minutes' where x.id=fid and x.company_id=p_company and x.owner_id=p_actor and x.stage='deleting' and x.cleanup_token=token;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor);
 end if;
 if p_action='read' then
  if (select count(*) from jsonb_object_keys(p_payload))<>2 or not(p_payload?&array['id','revision']) or jsonb_typeof(p_payload->'id') is distinct from 'string' or p_payload->'revision' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin fid:=(p_payload->>'id')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  select * into f from snote_forms_private.files x where x.id=fid and x.company_id=p_company and x.owner_id=p_actor and x.stage='active' and x.revision=1 and x.deleted_at is null;
  if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'document',snote_forms_private.document_value(f),'path',f.file_path,'sha256',f.sha256);
 end if;
 if p_action in('prepare','delete') then
  begin
   if jsonb_typeof(p_payload->'requestId') is distinct from 'string' then raise exception 'invalid';end if;rid:=(p_payload->>'requestId')::uuid;
  exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  if p_action='prepare' then
   if (select count(*) from jsonb_object_keys(p_payload))<>9 or not(p_payload?&array['requestId','title','filename','mimeType','size','sha256','width','height','formatVersion']) or p_payload->'formatVersion' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   if jsonb_typeof(p_payload->'title') is distinct from 'string' or char_length(p_payload->>'title') not between 1 and 120 or p_payload->>'title' is distinct from btrim(p_payload->>'title') or (p_payload->>'title')~'[[:cntrl:]]'
    or jsonb_typeof(p_payload->'filename') is distinct from 'string' or char_length(p_payload->>'filename') not between 1 and 180 or (p_payload->>'filename')~'[[:cntrl:]/\\]' or (p_payload->>'filename')~'^[[:space:]]*$'
    or jsonb_typeof(p_payload->'mimeType') is distinct from 'string' or p_payload->>'mimeType' not in('image/jpeg','image/png','image/webp') or jsonb_typeof(p_payload->'sha256') is distinct from 'string' or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   for key in select unnest(array['size','width','height']) loop if jsonb_typeof(p_payload->key) is distinct from 'number' or coalesce(p_payload->>key,'')!~'^[0-9]{1,8}$' then raise exception 'FORMS_INVALID' using errcode='22023';end if;end loop;
   if (p_payload->>'size')::integer not between 1 and 5242880 or (p_payload->>'width')::integer not between 1 and 16384 or (p_payload->>'height')::integer not between 1 and 16384 or (p_payload->>'width')::bigint*(p_payload->>'height')::bigint>40000000 then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  else
   if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['requestId','id','expectedRevision']) or jsonb_typeof(p_payload->'id') is distinct from 'string' or p_payload->'expectedRevision' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   begin fid:=(p_payload->>'id')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  end if;
  select * into r from snote_forms_private.requests x where x.id=rid for update;
  if found then
   if r.company_id<>p_company or r.actor_id<>p_actor or r.session_id<>p_session or r.action<>(case when p_action='prepare' then 'upload' else 'delete' end) or r.fingerprint<>p_payload then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
   if r.result is not null then return snote_forms_private.retry_result(r);end if;
  else
   if p_action='prepare' and (select count(*) from snote_forms_private.files x where x.company_id=p_company and x.owner_id=p_actor and (x.stage='active' or x.stage in('pending','verified') and x.expires_at>clock_timestamp()))>=100 then raise exception 'FORMS_LIMIT' using errcode='54000';end if;
   insert into snote_forms_private.requests(id,company_id,actor_id,session_id,action,fingerprint) values(rid,p_company,p_actor,p_session,case when p_action='prepare' then 'upload' else 'delete' end,p_payload) returning * into r;
   if p_action='prepare' then
    fid:=gen_random_uuid();ext:=case p_payload->>'mimeType' when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end;
    insert into snote_forms_private.files(id,request_id,company_id,owner_id,title,filename,mime_type,file_size,sha256,width,height,file_path) values(fid,rid,p_company,p_actor,p_payload->>'title',p_payload->>'filename',p_payload->>'mimeType',(p_payload->>'size')::integer,p_payload->>'sha256',(p_payload->>'width')::integer,(p_payload->>'height')::integer,p_company::text||'/'||p_actor::text||'/'||fid::text||ext);
   end if;
  end if;
  if p_action='delete' then
   select * into f from snote_forms_private.files x where x.id=fid and x.company_id=p_company and x.owner_id=p_actor and x.stage='active' and x.revision=1 and x.deleted_at is null for update;
   if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
   update snote_forms_private.files set revision=2,stage='orphan',deleted_at=clock_timestamp(),expires_at=clock_timestamp() where id=f.id;
   answer:=jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'id',fid,'revision',2,'deleted',true,'duplicate',false);
   update snote_forms_private.requests set result=answer where id=rid;return answer;
  end if;
 elsif p_action in('verify','publish','status','discard') then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload?'requestId') or jsonb_typeof(p_payload->'requestId') is distinct from 'string' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin rid:=(p_payload->>'requestId')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  select * into r from snote_forms_private.requests x where x.id=rid and x.company_id=p_company and x.actor_id=p_actor and x.session_id=p_session for update;
  if not found or (r.action<>'upload' and p_action<>'status') then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
  if r.result is not null then return snote_forms_private.retry_result(r);end if;
 else raise exception 'FORMS_INVALID' using errcode='22023';end if;
 if r.action<>'upload' then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 select * into f from snote_forms_private.files x where x.request_id=rid and x.company_id=p_company and x.owner_id=p_actor for update;
 if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 if p_action='discard' then
  update snote_forms_private.files set stage='orphan',expires_at=clock_timestamp() where id=f.id and stage in('pending','verified');
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor);
 end if;
 if f.stage not in('pending','verified') or f.expires_at<=clock_timestamp() then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 if p_action='verify' then
  select * into o from storage.objects x where x.bucket_id='snote-dealer-forms' and x.name=f.file_path for share;
  if not found or o.metadata->>'mimetype' is distinct from f.mime_type or jsonb_typeof(o.metadata->'size') is distinct from 'number' or o.metadata->>'size' is distinct from f.file_size::text then raise exception 'FORMS_FILE_MISSING' using errcode='40001';end if;
  update snote_forms_private.files set stage='verified' where id=f.id;f.stage:='verified';
 elsif p_action='publish' then
  if f.stage<>'verified' then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
  update snote_forms_private.files set stage='active' where id=f.id;f.stage:='active';
  answer:=jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'document',snote_forms_private.document_value(f),'duplicate',false);
  update snote_forms_private.requests set result=answer where id=rid;return answer;
 end if;
 return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'requestId',rid,'fileId',f.id,'path',f.file_path,'stage',f.stage);
end$$;
create or replace function public.snote_dealer_forms_context(p_expected_company_id uuid) returns jsonb language sql security invoker set search_path='' as $$select snote_forms_private.context(p_expected_company_id);$$;
create or replace function public.snote_dealer_forms_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select snote_forms_private.action(p_actor,p_session,p_company,p_action,p_payload);$$;
revoke all on function snote_forms_private.actor(uuid,uuid,uuid),snote_forms_private.context(uuid),snote_forms_private.document_value(snote_forms_private.files),snote_forms_private.retry_result(snote_forms_private.requests),snote_forms_private.action(uuid,uuid,uuid,text,jsonb),public.snote_dealer_forms_context(uuid),public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_forms_private.context(uuid),public.snote_dealer_forms_context(uuid) to authenticated;
grant execute on function snote_forms_private.action(uuid,uuid,uuid,text,jsonb),public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
