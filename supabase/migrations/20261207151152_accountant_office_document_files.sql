-- Expand the five existing private company document slots to the same file types as the forms library.
-- Keep the 5 MiB limit, service-only publication, accountant/admin scope and all CAS/session checks.
begin;
do $bucket$ begin
 if not exists(select 1 from storage.buckets where id='snote-office-documents' and public=false and file_size_limit=5242880 and (allowed_mime_types=array['image/jpeg','image/png','image/webp'] or allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'])) then raise exception 'OFFICE_BUCKET_CONFLICT' using errcode='55000';end if;
 update storage.buckets set allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'] where id='snote-office-documents';
end $bucket$;
alter table snote_office_private.files
 alter column width drop not null,
 alter column height drop not null,
 drop constraint if exists files_mime_type_check,
 drop constraint if exists files_check1,
 drop constraint if exists files_document_dimensions_check;
alter table snote_office_private.files
 add constraint files_mime_type_check check(mime_type in('image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation')),
 add constraint files_document_dimensions_check check(
  (mime_type in('image/jpeg','image/png','image/webp') and width is not null and height is not null and width>0 and height>0 and width::bigint*height<=40000000)
  or (mime_type not in('image/jpeg','image/png','image/webp') and width is null and height is null)
 ),
 add constraint files_check1 check(file_path=company_id::text||'/'||kind||'/'||id::text||case mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' when 'application/x-hwp' then '.hwp' when 'application/vnd.hancom.hwpx' then '.hwpx' when 'application/msword' then '.doc' when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx' when 'application/vnd.ms-excel' then '.xls' when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx' when 'application/vnd.ms-powerpoint' then '.ppt' when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then '.pptx' end);
-- Only MIME, dimensions and immutable file extensions differ from the original dispatcher.
create or replace function snote_office_private.action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;key text;rid uuid;fid uuid;expected integer;r snote_office_private.requests;f snote_office_private.files;s snote_office_private.slots;o storage.objects;
 answer jsonb;fingerprint jsonb;revision_now integer;ext text;token uuid;rows jsonb:='[]'::jsonb;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'OFFICE_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
 if p_action='list' then
  if p_payload<>'{}'::jsonb then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  select jsonb_agg(snote_office_private.slot_value(p_company,v.kind) order by v.ord) into rows from (values('businessRegistration',1),('vehicleBusinessRegistration',2),('shareholders',3),('corporatePassbook',4),('representativeId',5))v(kind,ord);
  return jsonb_build_object('ok',true,'companyId',p_company,'documents',rows);
 end if;
 if p_action='cleanup_claim' then
  if p_payload<>'{}'::jsonb then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  for f in select * from snote_office_private.files x where x.company_id=p_company and x.stage in('pending','verified','orphan','deleting') and x.expires_at<=clock_timestamp() and not exists(select 1 from snote_office_private.slots z where z.active_file_id=x.id) order by x.expires_at,x.id limit 5 for update skip locked loop
   token:=gen_random_uuid();update snote_office_private.files set stage='deleting',cleanup_token=token,expires_at=clock_timestamp()+interval'5 minutes' where id=f.id;
   rows:=rows||jsonb_build_array(jsonb_build_object('fileId',f.id,'path',f.file_path,'token',token));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'files',rows);
 end if;
 if p_action='cleanup_finish' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['fileId','token','success']) or jsonb_typeof(p_payload->'success')<>'boolean' then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  begin fid:=(p_payload->>'fileId')::uuid;token:=(p_payload->>'token')::uuid;exception when others then raise exception 'OFFICE_INVALID' using errcode='22023';end;
  update snote_office_private.files x set stage=case when (p_payload->>'success')::boolean then 'deleted' else 'orphan' end,cleanup_token=null,expires_at=clock_timestamp()+interval'5 minutes' where x.id=fid and x.company_id=p_company and x.stage='deleting' and x.cleanup_token=token and not exists(select 1 from snote_office_private.slots z where z.active_file_id=x.id);
  return jsonb_build_object('ok',true,'companyId',p_company);
 end if;
 if p_action in('verify','publish','status','discard') then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload?'requestId') then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  begin rid:=(p_payload->>'requestId')::uuid;exception when others then raise exception 'OFFICE_INVALID' using errcode='22023';end;
  select * into r from snote_office_private.requests x where x.id=rid and x.company_id=p_company and x.actor_id=p_actor and x.session_id=p_session;
  if not found then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;k:=r.kind;
 else
  k:=p_payload->>'kind';if k is null or k not in('businessRegistration','vehicleBusinessRegistration','shareholders','corporatePassbook','representativeId') then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('snote-office:'||p_company::text||':'||k,0));
 select * into s from snote_office_private.slots x where x.company_id=p_company and x.kind=k for update;revision_now:=coalesce(s.revision,0);
 if p_action='read' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['kind','fileId','revision']) or jsonb_typeof(p_payload->'revision') is distinct from 'number' or (p_payload->>'revision')!~'^[0-9]{1,10}$' then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  begin fid:=(p_payload->>'fileId')::uuid;exception when others then raise exception 'OFFICE_INVALID' using errcode='22023';end;
  if s.active_file_id is distinct from fid or fid is null or s.revision::text is distinct from p_payload->>'revision' then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
  select * into f from snote_office_private.files x where x.id=fid and x.company_id=p_company and x.kind=k and x.stage='active';
  if not found then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
  return jsonb_build_object('ok',true,'companyId',p_company,'document',snote_office_private.slot_value(p_company,k),'path',f.file_path,'sha256',f.sha256);
 end if;
 if p_action in('prepare','delete') then
  begin
   if jsonb_typeof(p_payload->'requestId') is distinct from 'string' or jsonb_typeof(p_payload->'expectedRevision') is distinct from 'number' or (p_payload->>'expectedRevision')!~'^[0-9]{1,10}$' then raise exception 'invalid';end if;
   rid:=(p_payload->>'requestId')::uuid;expected:=(p_payload->>'expectedRevision')::integer;
  exception when others then raise exception 'OFFICE_INVALID' using errcode='22023';end;
  if expected<0 or expected>=2147483647 then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  if p_action='prepare' then
   if (select count(*) from jsonb_object_keys(p_payload))<>10 or not(p_payload?&array['requestId','kind','expectedRevision','filename','mimeType','size','sha256','width','height','formatVersion']) or p_payload->'formatVersion' is distinct from '1'::jsonb then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   if jsonb_typeof(p_payload->'filename') is distinct from 'string' or char_length(p_payload->>'filename') not between 1 and 180 or (p_payload->>'filename')~'[[:cntrl:]/\\]' or (p_payload->>'filename')~'^[[:space:]]*$' or jsonb_typeof(p_payload->'mimeType') is distinct from 'string' or p_payload->>'mimeType' not in('image/jpeg','image/png','image/webp','application/pdf','application/x-hwp','application/vnd.hancom.hwpx','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation') or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   if jsonb_typeof(p_payload->'size') is distinct from 'number' or coalesce(p_payload->>'size','')!~'^[0-9]{1,8}$' then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   if (p_payload->>'size')::integer not between 1 and 5242880 then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   if p_payload->>'mimeType' in('image/jpeg','image/png','image/webp') then
    for key in select unnest(array['width','height']) loop if jsonb_typeof(p_payload->key) is distinct from 'number' or coalesce(p_payload->>key,'')!~'^[0-9]{1,8}$' then raise exception 'OFFICE_INVALID' using errcode='22023';end if;end loop;
    if (p_payload->>'width')::integer<1 or (p_payload->>'height')::integer<1 or (p_payload->>'width')::bigint*(p_payload->>'height')::bigint>40000000 then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   elsif p_payload->'width' is distinct from 'null'::jsonb or p_payload->'height' is distinct from 'null'::jsonb then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  else
   if (select count(*) from jsonb_object_keys(p_payload))<>4 or not(p_payload?&array['requestId','kind','fileId','expectedRevision']) then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
   begin fid:=(p_payload->>'fileId')::uuid;exception when others then raise exception 'OFFICE_INVALID' using errcode='22023';end;
   if fid is null then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
  end if;
  fingerprint:=p_payload;
  select * into r from snote_office_private.requests x where x.id=rid for update;
  if found then
   if r.company_id<>p_company or r.kind<>k or r.actor_id<>p_actor or r.session_id<>p_session or r.action<>(case when p_action='prepare' then 'upload' else 'delete' end) or r.fingerprint<>fingerprint then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
   if r.result is not null then return snote_office_private.retry_result(r);end if;
  else
   if revision_now<>expected then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
   if p_action='prepare' and (select count(*) from snote_office_private.files x where x.company_id=p_company and x.stage in('pending','verified') and x.expires_at>clock_timestamp())>=20 then raise exception 'OFFICE_BUSY' using errcode='54000';end if;
   insert into snote_office_private.requests(id,company_id,kind,actor_id,session_id,action,fingerprint) values(rid,p_company,k,p_actor,p_session,case when p_action='prepare' then 'upload' else 'delete' end,fingerprint) returning * into r;
   if p_action='prepare' then
    fid:=gen_random_uuid();ext:=case p_payload->>'mimeType' when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' when 'application/x-hwp' then '.hwp' when 'application/vnd.hancom.hwpx' then '.hwpx' when 'application/msword' then '.doc' when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx' when 'application/vnd.ms-excel' then '.xls' when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx' when 'application/vnd.ms-powerpoint' then '.ppt' when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then '.pptx' end;
    insert into snote_office_private.files(id,request_id,company_id,kind,file_path,mime_type,file_size,filename,sha256,width,height) values(fid,rid,p_company,k,p_company::text||'/'||k||'/'||fid::text||ext,p_payload->>'mimeType',(p_payload->>'size')::integer,p_payload->>'filename',p_payload->>'sha256',(p_payload->>'width')::integer,(p_payload->>'height')::integer);
   end if;
  end if;
  if p_action='delete' then
   if revision_now<>expected or s.active_file_id is distinct from fid then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
   update snote_office_private.slots set active_file_id=null,revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor,deleted_at=clock_timestamp() where company_id=p_company and kind=k;
   update snote_office_private.files set stage='orphan',expires_at=clock_timestamp() where id=fid and stage='active';
   answer:=jsonb_build_object('ok',true,'companyId',p_company,'document',snote_office_private.slot_value(p_company,k),'duplicate',false);
   update snote_office_private.requests set result=answer where id=rid;return answer;
  end if;
 end if;
 select * into r from snote_office_private.requests x where x.id=rid for update;
 if r.result is not null then return snote_office_private.retry_result(r);end if;
 if r.action<>'upload' then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
 select * into f from snote_office_private.files x where x.request_id=rid for update;
 if p_action='discard' then
  update snote_office_private.files set stage='orphan',expires_at=clock_timestamp() where id=f.id and stage in('pending','verified');return jsonb_build_object('ok',true,'companyId',p_company);
 end if;
 if f.stage not in('pending','verified') or f.expires_at<=clock_timestamp() then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
 if p_action='verify' then
  select * into o from storage.objects x where x.bucket_id='snote-office-documents' and x.name=f.file_path for share;
  if not found or o.metadata->>'mimetype' is distinct from f.mime_type or jsonb_typeof(o.metadata->'size') is distinct from 'number' or o.metadata->>'size' is distinct from f.file_size::text then raise exception 'OFFICE_FILE_MISSING' using errcode='40001';end if;
  update snote_office_private.files set stage='verified' where id=f.id;f.stage:='verified';
 elsif p_action='publish' then
  if f.stage<>'verified' or revision_now<>(r.fingerprint->>'expectedRevision')::integer then raise exception 'OFFICE_CONFLICT' using errcode='40001';end if;
  if s.active_file_id is not null then update snote_office_private.files set stage='orphan',expires_at=clock_timestamp() where id=s.active_file_id and stage='active';end if;
  insert into snote_office_private.slots(company_id,kind,active_file_id,revision,updated_by) values(p_company,k,f.id,revision_now+1,p_actor) on conflict(company_id,kind) do update set active_file_id=excluded.active_file_id,revision=excluded.revision,updated_at=clock_timestamp(),updated_by=p_actor,deleted_at=null;
  update snote_office_private.files set stage='active' where id=f.id;
  answer:=jsonb_build_object('ok',true,'companyId',p_company,'document',snote_office_private.slot_value(p_company,k),'duplicate',false);
  update snote_office_private.requests x set result=answer where x.id=rid;return answer;
 elsif p_action not in('status','prepare','verify') then raise exception 'OFFICE_INVALID' using errcode='22023';end if;
 return jsonb_build_object('ok',true,'companyId',p_company,'requestId',rid,'fileId',f.id,'path',f.file_path,'stage',f.stage);
end$$;
-- CREATE OR REPLACE preserves the existing owner and function ACLs. No grants, policies or roles change.
notify pgrst,'reload schema';
commit;
