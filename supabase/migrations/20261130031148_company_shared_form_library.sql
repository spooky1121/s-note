-- The company form library replaces the unused personal image-only library.
-- All normal members may read; only active accountants may add or delete files.
-- Abort rather than exposing any live or pending personal upload at cutover.
begin;
lock table snote_forms_private.requests,snote_forms_private.files in access exclusive mode;
create table if not exists snote_forms_private.library_settings(
 singleton boolean primary key default true check(singleton),
 mode text not null check(mode='company'),
 created_at timestamptz not null default clock_timestamp()
);
alter table snote_forms_private.library_settings enable row level security;
revoke all on table snote_forms_private.library_settings from public,anon,authenticated,service_role;
do $cutover$ begin
 if not exists(select 1 from snote_forms_private.library_settings where singleton and mode='company') then
  if exists(select 1 from snote_forms_private.files where stage in('active','pending','verified')) then raise exception 'FORMS_PERSONAL_FILES_PRESENT' using errcode='55000';end if;
  insert into snote_forms_private.library_settings(singleton,mode) values(true,'company');
 end if;
end $cutover$;

-- Cached pre-cutover function bodies omit this field and must fail closed.
alter table snote_forms_private.requests add column if not exists library_mode text not null default 'personal';
alter table snote_forms_private.requests drop constraint if exists forms_request_library_mode;
alter table snote_forms_private.requests add constraint forms_request_library_mode check(library_mode in('personal','company'));

alter table snote_forms_private.files
 drop constraint if exists files_mime_type_check,
 drop constraint if exists files_width_check,
 drop constraint if exists files_height_check,
 drop constraint if exists files_check,
 drop constraint if exists files_check3,
 drop constraint if exists forms_file_type,
 drop constraint if exists forms_file_dimensions,
 drop constraint if exists forms_file_path,
 alter column width drop not null,
 alter column height drop not null;
alter table snote_forms_private.files
 add constraint forms_file_type check(mime_type in('image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation')),
 add constraint forms_file_dimensions check((mime_type like 'image/%' and width is not null and height is not null and width between 1 and 16384 and height between 1 and 16384 and width::bigint*height<=40000000) or (mime_type not like 'image/%' and width is null and height is null)),
 add constraint forms_file_path check(file_path=company_id::text||'/'||owner_id::text||'/'||id::text||case mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' when 'application/x-hwp' then '.hwp' when 'application/vnd.hancom.hwpx' then '.hwpx' when 'application/msword' then '.doc' when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx' when 'application/vnd.ms-excel' then '.xls' when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx' when 'application/vnd.ms-powerpoint' then '.ppt' when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then '.pptx' end);
create index if not exists forms_files_company_live on snote_forms_private.files(company_id,created_at desc,id) where stage='active';
create index if not exists forms_files_company_capacity on snote_forms_private.files(company_id,stage,expires_at) where stage in('active','pending','verified');
create index if not exists forms_files_company_cleanup on snote_forms_private.files(company_id,expires_at,id) where stage in('pending','verified','orphan','deleting');

do $bucket$ declare expected text[]:=array['image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'];begin
 if not exists(select 1 from storage.buckets where id='snote-dealer-forms' and not public and file_size_limit=5242880 and (allowed_mime_types=array['image/jpeg','image/png','image/webp'] or allowed_mime_types=expected)) then raise exception 'FORMS_BUCKET_CONFLICT' using errcode='55000';end if;
 update storage.buckets set allowed_mime_types=expected where id='snote-dealer-forms' and allowed_mime_types is distinct from expected;
end $bucket$;

create or replace function snote_forms_private.actor_role(p_actor uuid,p_session uuid,p_company uuid)
returns text language plpgsql set search_path='' as $$
declare member_role text;
begin
 if p_actor is null or p_session is null or p_company is null then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 begin perform 1 from snote_operator_private.verified_session(p_actor,p_session);exception when insufficient_privilege then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end;
 select m.role into member_role from public.zc_members m where m.user_id=p_actor and m.company_id=p_company and m.active and m.role in('admin','dealer','accountant') for share;
 if not found or exists(select 1 from snote_operator_private.operators o where o.user_id=p_actor) then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 perform 1 from public.zc_companies c where c.id=p_company and not exists(select 1 from snote_operator_private.company_state s where s.company_id=c.id and s.archived) for share;
 if not found then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 return member_role;
end$$;
create or replace function snote_forms_private.request_boundary()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.library_mode is distinct from 'company' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 if tg_op='UPDATE' and row(new.id,new.company_id,new.actor_id,new.session_id,new.action,new.fingerprint,new.created_at,new.library_mode) is distinct from row(old.id,old.company_id,old.actor_id,old.session_id,old.action,old.fingerprint,old.created_at,old.library_mode) then raise exception 'FORMS_INVALID' using errcode='22023';end if;
 if snote_forms_private.actor_role(new.actor_id,new.session_id,new.company_id)<>'accountant' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 return new;
end$$;
create or replace function snote_forms_private.file_boundary()
returns trigger language plpgsql set search_path='' as $$
declare r snote_forms_private.requests;
begin
 if tg_op='UPDATE' then
  if row(new.id,new.request_id,new.company_id,new.owner_id,new.title,new.filename,new.mime_type,new.file_size,new.sha256,new.width,new.height,new.file_path,new.created_at) is distinct from row(old.id,old.request_id,old.company_id,old.owner_id,old.title,old.filename,old.mime_type,old.file_size,old.sha256,old.width,old.height,old.file_path,old.created_at) then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  -- Delete/cleanup is authorized by its current accountant, not the uploader.
  if new.stage<>'active' or old.stage='active' then return new;end if;
 end if;
 select * into r from snote_forms_private.requests x where x.id=new.request_id and x.company_id=new.company_id and x.actor_id=new.owner_id and x.action='upload' and x.library_mode='company';
 if not found then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 if snote_forms_private.actor_role(r.actor_id,r.session_id,r.company_id)<>'accountant' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 if (tg_op='INSERT' and new.stage<>'pending') or (tg_op='UPDATE' and old.stage<>'verified') then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 return new;
end$$;
drop trigger if exists forms_request_boundary on snote_forms_private.requests;
create trigger forms_request_boundary before insert or update on snote_forms_private.requests for each row execute function snote_forms_private.request_boundary();
drop trigger if exists forms_file_boundary on snote_forms_private.files;
create trigger forms_file_boundary before insert or update on snote_forms_private.files for each row execute function snote_forms_private.file_boundary();

create or replace function snote_forms_private.actor(p_actor uuid,p_session uuid,p_company uuid)
returns void language plpgsql set search_path='' as $$
begin perform snote_forms_private.actor_role(p_actor,p_session,p_company);end$$;
create or replace function snote_forms_private.context(p_expected_company_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();s uuid;member_role text;
begin
 if auth.jwt()->>'role' is distinct from 'authenticated' or auth.jwt()->>'is_anonymous'='true' or a is null then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 s:=snote_operator_private.claim_session();member_role:=snote_forms_private.actor_role(a,s,p_expected_company_id);
 return jsonb_build_object('ok',true,'companyId',p_expected_company_id,'ownerId',a,'actorId',a,'sessionId',s,'canManage',member_role='accountant');
end$$;
create or replace function snote_forms_private.retry_result(p_request snote_forms_private.requests)
returns jsonb language plpgsql stable set search_path='' as $$
declare f snote_forms_private.files;
begin
 if p_request.library_mode is distinct from 'company' or p_request.result is null then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 if p_request.action='upload' then
  select * into f from snote_forms_private.files x where x.request_id=p_request.id and x.company_id=p_request.company_id and x.owner_id=p_request.actor_id and x.stage='active' and x.revision=1;
  if not found or p_request.result->'document' is distinct from snote_forms_private.document_value(f) then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 else
  select * into f from snote_forms_private.files x where x.id=(p_request.fingerprint->>'id')::uuid and x.company_id=p_request.company_id and x.revision=2 and x.deleted_at is not null and x.stage in('orphan','deleting','deleted');
  if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
 end if;
 return p_request.result||jsonb_build_object('duplicate',true);
end$$;
create or replace function snote_forms_private.action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid;fid uuid;expected integer;r snote_forms_private.requests;f snote_forms_private.files;o storage.objects;answer jsonb;ext text;token uuid;rows jsonb:='[]'::jsonb;key text;member_role text;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 member_role:=snote_forms_private.actor_role(p_actor,p_session,p_company);
 if p_action not in('list','read') and member_role<>'accountant' then raise exception 'FORMS_FORBIDDEN' using errcode='42501';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'FORMS_INVALID' using errcode='22023';end if;
 -- One company lock serializes shared reservations, deletion and capacity checks.
 perform pg_advisory_xact_lock(hashtextextended('snote-forms-company:'||p_company::text,0));
 if p_action='list' then
  if p_payload<>'{}'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  select coalesce(jsonb_agg(snote_forms_private.document_value(x) order by x.created_at desc,x.id),'[]'::jsonb) into rows from snote_forms_private.files x where x.company_id=p_company and x.stage='active' and x.revision=1 and x.deleted_at is null;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'documents',rows);
 end if;
 if p_action='cleanup_claim' then
  if p_payload<>'{}'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  for f in select * from snote_forms_private.files x where x.company_id=p_company and x.stage in('pending','verified','orphan','deleting') and x.expires_at<=clock_timestamp() order by x.expires_at,x.id limit 5 for update skip locked loop
   token:=gen_random_uuid();update snote_forms_private.files set stage='deleting',cleanup_token=token,expires_at=clock_timestamp()+interval'5 minutes' where id=f.id;
   rows:=rows||jsonb_build_array(jsonb_build_object('fileId',f.id,'path',f.file_path,'token',token,'storageOwnerId',f.owner_id));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'files',rows);
 end if;
 if p_action='cleanup_finish' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['fileId','token','success']) or jsonb_typeof(p_payload->'success') is distinct from 'boolean' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin
   if jsonb_typeof(p_payload->'fileId') is distinct from 'string' or jsonb_typeof(p_payload->'token') is distinct from 'string' then raise exception 'invalid';end if;
   fid:=(p_payload->>'fileId')::uuid;token:=(p_payload->>'token')::uuid;
  exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  update snote_forms_private.files x set stage=case when (p_payload->>'success')::boolean then 'deleted' else 'orphan' end,cleanup_token=null,expires_at=clock_timestamp()+interval'5 minutes' where x.id=fid and x.company_id=p_company and x.stage='deleting' and x.cleanup_token=token;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor);
 end if;
 if p_action='read' then
  if (select count(*) from jsonb_object_keys(p_payload))<>2 or not(p_payload?&array['id','revision']) or jsonb_typeof(p_payload->'id') is distinct from 'string' or p_payload->'revision' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin fid:=(p_payload->>'id')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  select * into f from snote_forms_private.files x where x.id=fid and x.company_id=p_company and x.stage='active' and x.revision=1 and x.deleted_at is null;
  if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'document',snote_forms_private.document_value(f),'path',f.file_path,'sha256',f.sha256,'storageOwnerId',f.owner_id);
 end if;
 if p_action in('prepare','delete') then
  begin
   if jsonb_typeof(p_payload->'requestId') is distinct from 'string' then raise exception 'invalid';end if;rid:=(p_payload->>'requestId')::uuid;
  exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  if p_action='prepare' then
   if (select count(*) from jsonb_object_keys(p_payload))<>9 or not(p_payload?&array['requestId','title','filename','mimeType','size','sha256','width','height','formatVersion']) or p_payload->'formatVersion' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   if jsonb_typeof(p_payload->'title') is distinct from 'string' or char_length(p_payload->>'title') not between 1 and 120 or p_payload->>'title' is distinct from btrim(p_payload->>'title') or (p_payload->>'title')~'[[:cntrl:]]'
    or jsonb_typeof(p_payload->'filename') is distinct from 'string' or char_length(p_payload->>'filename') not between 1 and 180 or (p_payload->>'filename')~'[[:cntrl:]/\\]' or (p_payload->>'filename')~'^[[:space:]]*$'
    or jsonb_typeof(p_payload->'mimeType') is distinct from 'string' or p_payload->>'mimeType' not in('image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation') or jsonb_typeof(p_payload->'sha256') is distinct from 'string' or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   if jsonb_typeof(p_payload->'size') is distinct from 'number' or coalesce(p_payload->>'size','')!~'^[0-9]{1,8}$' or (p_payload->>'size')::integer not between 1 and 5242880 then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   if p_payload->>'mimeType' like 'image/%' then
    for key in select unnest(array['width','height']) loop if jsonb_typeof(p_payload->key) is distinct from 'number' or coalesce(p_payload->>key,'')!~'^[0-9]{1,8}$' then raise exception 'FORMS_INVALID' using errcode='22023';end if;end loop;
    if (p_payload->>'width')::integer not between 1 and 16384 or (p_payload->>'height')::integer not between 1 and 16384 or (p_payload->>'width')::bigint*(p_payload->>'height')::bigint>40000000 then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   elsif p_payload->'width' is distinct from 'null'::jsonb or p_payload->'height' is distinct from 'null'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  else
   if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['requestId','id','expectedRevision']) or jsonb_typeof(p_payload->'id') is distinct from 'string' or p_payload->'expectedRevision' is distinct from '1'::jsonb then raise exception 'FORMS_INVALID' using errcode='22023';end if;
   begin fid:=(p_payload->>'id')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  end if;
  select * into r from snote_forms_private.requests x where x.id=rid for update;
  if found then
   if r.library_mode is distinct from 'company' or r.company_id<>p_company or r.actor_id<>p_actor or r.session_id<>p_session or r.action<>(case when p_action='prepare' then 'upload' else 'delete' end) or r.fingerprint<>p_payload then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
   if r.result is not null then return snote_forms_private.retry_result(r);end if;
  else
   if p_action='prepare' and (select count(*) from snote_forms_private.files x where x.company_id=p_company and (x.stage='active' or x.stage in('pending','verified') and x.expires_at>clock_timestamp()))>=100 then raise exception 'FORMS_LIMIT' using errcode='54000';end if;
   insert into snote_forms_private.requests(id,company_id,actor_id,session_id,action,fingerprint,library_mode) values(rid,p_company,p_actor,p_session,case when p_action='prepare' then 'upload' else 'delete' end,p_payload,'company') returning * into r;
   if p_action='prepare' then
    fid:=gen_random_uuid();ext:=case p_payload->>'mimeType' when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' when 'application/x-hwp' then '.hwp' when 'application/vnd.hancom.hwpx' then '.hwpx' when 'application/msword' then '.doc' when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx' when 'application/vnd.ms-excel' then '.xls' when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx' when 'application/vnd.ms-powerpoint' then '.ppt' when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then '.pptx' end;
    insert into snote_forms_private.files(id,request_id,company_id,owner_id,title,filename,mime_type,file_size,sha256,width,height,file_path) values(fid,rid,p_company,p_actor,p_payload->>'title',p_payload->>'filename',p_payload->>'mimeType',(p_payload->>'size')::integer,p_payload->>'sha256',(p_payload->>'width')::integer,(p_payload->>'height')::integer,p_company::text||'/'||p_actor::text||'/'||fid::text||ext);
   end if;
  end if;
  if p_action='delete' then
   select * into f from snote_forms_private.files x where x.id=fid and x.company_id=p_company and x.stage='active' and x.revision=1 and x.deleted_at is null for update;
   if not found then raise exception 'FORMS_CONFLICT' using errcode='40001';end if;
   update snote_forms_private.files set revision=2,stage='orphan',deleted_at=clock_timestamp(),expires_at=clock_timestamp() where id=f.id;
   answer:=jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'id',fid,'revision',2,'deleted',true,'duplicate',false);
   update snote_forms_private.requests set result=answer where id=rid;return answer;
  end if;
 elsif p_action in('verify','publish','status','discard') then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload?'requestId') or jsonb_typeof(p_payload->'requestId') is distinct from 'string' then raise exception 'FORMS_INVALID' using errcode='22023';end if;
  begin rid:=(p_payload->>'requestId')::uuid;exception when others then raise exception 'FORMS_INVALID' using errcode='22023';end;
  select * into r from snote_forms_private.requests x where x.id=rid and x.company_id=p_company and x.actor_id=p_actor and x.session_id=p_session and x.library_mode='company' for update;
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
revoke all on function snote_forms_private.request_boundary(),snote_forms_private.file_boundary(),snote_forms_private.actor_role(uuid,uuid,uuid),snote_forms_private.actor(uuid,uuid,uuid),snote_forms_private.context(uuid),snote_forms_private.document_value(snote_forms_private.files),snote_forms_private.retry_result(snote_forms_private.requests),snote_forms_private.action(uuid,uuid,uuid,text,jsonb),public.snote_dealer_forms_context(uuid),public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_forms_private.context(uuid),public.snote_dealer_forms_context(uuid) to authenticated;
grant execute on function snote_forms_private.action(uuid,uuid,uuid,text,jsonb),public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
