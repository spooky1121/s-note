-- Explicitly selected scanner drafts may fill an empty same-company document
-- slot. The Pages server verifies the signed OCR proof and exact image bytes.
-- Originals, existing vehicle documents, Auth and analysis-v1 remain unchanged.
begin;
create table if not exists snote_scanner_private.vehicle_links(
 draft_id uuid primary key,
 company_id uuid not null references public.zc_companies(id),
 actor_id uuid not null references auth.users(id),session_id uuid not null,
 source jsonb not null check(jsonb_typeof(source)='object'),
 sha256 text not null check(sha256~'^[a-f0-9]{64}$'),
 mime_type text not null check(mime_type in('image/jpeg','image/png','image/webp')),
 file_size integer not null check(file_size between 1 and 5242880),
 document_type text not null check(document_type in('registration','performance-1','performance-2')),
 plate text not null,
 filename text not null check(char_length(filename) between 1 and 180 and filename!~'[[:cntrl:]/\\]'),
 group_name text not null check(group_name in('registration','inspection1','inspection2')),
 status text not null check(status in('prepared','linked','skipped','abandoned')),
 reason text check(reason in('not-found','ambiguous','invalid-target','existing-document','vehicle-changed','expired')),
 target_owner_id uuid,car_id text,media_id uuid,file_path text unique,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval'30 minutes',
 linked_at timestamptz,cleanup_token uuid,cleaned_at timestamptz,
 check((media_id is null and file_path is null and target_owner_id is null and car_id is null) or (media_id is not null and file_path is not null and target_owner_id is not null and car_id is not null)),
 check(status not in('prepared','linked') or media_id is not null),
 check(status<>'linked' or linked_at is not null)
);
create index if not exists scanner_vehicle_links_cleanup on snote_scanner_private.vehicle_links(company_id,expires_at) where status in('prepared','skipped','abandoned') and file_path is not null and cleaned_at is null;
alter table snote_scanner_private.vehicle_links enable row level security;
revoke all on snote_scanner_private.vehicle_links from public,anon,authenticated,service_role;
drop policy if exists scanner_vehicle_links_direct_deny on snote_scanner_private.vehicle_links;
create policy scanner_vehicle_links_direct_deny on snote_scanner_private.vehicle_links for all to anon,authenticated,service_role using(false) with check(false);

create or replace function snote_scanner_private.link_plate(p_value text)
returns text language sql immutable strict set search_path='' as $$
 select regexp_replace(translate(normalize(p_value,NFKC),' .-'||chr(183)||chr(8203)||chr(8204)||chr(8205)||chr(65279),''),'[[:space:]]','','g');
$$;
create or replace function snote_scanner_private.link_target(p_company uuid,p_plate text)
returns jsonb language sql stable set search_path='' as $$
 with cars as materialized(
  select d.owner_id,c from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c
  where d.company_id=p_company and d.dataset='cars' and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
 ),matches as materialized(select * from cars where snote_scanner_private.link_plate(c->>'plate')=p_plate)
 select case when (select count(*) from matches)<>1 then jsonb_build_object('count',(select count(*) from matches))
  else (select jsonb_build_object('count',1,'ownerId',m.owner_id,'carId',m.c->>'id','idCount',(select count(*) from cars x where x.c->>'id'=m.c->>'id')) from matches m) end;
$$;
create or replace function snote_scanner_private.link_value(p_row snote_scanner_private.vehicle_links,p_duplicate boolean)
returns jsonb language sql stable strict set search_path='' as $$
 select jsonb_build_object('ok',true,'companyId',p_row.company_id,'draftId',p_row.draft_id,'status',p_row.status,'reason',p_row.reason,'duplicate',p_duplicate,
  'plan',case when p_row.status in('prepared','linked') then jsonb_build_object('mediaId',p_row.media_id,'path',p_row.file_path,'bucket','zc-vehicle-private','mimeType',p_row.mime_type,'size',p_row.file_size,'sha256',p_row.sha256,'ownerId',p_row.target_owner_id,'uploaderId',p_row.actor_id,'carId',p_row.car_id,'group',p_row.group_name,'filename',p_row.filename,'plate',p_row.plate) else null end);
$$;
create or replace function snote_scanner_private.link_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_scanner_private.vehicle_links;target jsonb;did uuid;sha text;dtype text;slot text;mime text;file_name text;plate_value text;sz integer;w integer;h integer;reason_value text;token uuid;media_value uuid;path_value text;files jsonb:='[]'::jsonb;o storage.objects;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 -- Same lock/order as all ordinary vehicle writes, uploads, deletes and restores.
 perform snote_private.recycle_lock(p_company);
 if p_action='cleanup_claim' then
  if p_payload<>'{}'::jsonb then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  for r in select x.* from snote_scanner_private.vehicle_links x where x.company_id=p_company and x.status in('prepared','skipped','abandoned') and x.file_path is not null and x.cleaned_at is null and x.expires_at<=clock_timestamp()
   and not exists(select 1 from public.zc_media m where m.file_path=x.file_path)
   and not exists(select 1 from snote_private.recycle_files f where f.bucket_id='zc-vehicle-private' and f.file_path=x.file_path)
   order by x.expires_at,x.draft_id limit 5 for update skip locked loop
   token:=gen_random_uuid();update snote_scanner_private.vehicle_links set status='abandoned',reason=coalesce(reason,'expired'),cleanup_token=token,expires_at=clock_timestamp()+interval'5 minutes' where draft_id=r.draft_id;
   files:=files||jsonb_build_array(jsonb_build_object('draftId',r.draft_id,'path',r.file_path,'token',token));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'files',files);
 end if;
 if p_action='cleanup_finish' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['draftId','token','success']) or jsonb_typeof(p_payload->'draftId') is distinct from 'string' or coalesce(p_payload->>'draftId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or jsonb_typeof(p_payload->'token') is distinct from 'string' or coalesce(p_payload->>'token','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or jsonb_typeof(p_payload->'success') is distinct from 'boolean' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  did:=(p_payload->>'draftId')::uuid;token:=(p_payload->>'token')::uuid;
  update snote_scanner_private.vehicle_links x set cleaned_at=case when (p_payload->>'success')::boolean then clock_timestamp() end,cleanup_token=null,expires_at=clock_timestamp()+interval'5 minutes'
   where x.draft_id=did and x.company_id=p_company and x.status='abandoned' and x.cleanup_token=token
   and not exists(select 1 from public.zc_media m where m.file_path=x.file_path)
   and not exists(select 1 from snote_private.recycle_files f where f.bucket_id='zc-vehicle-private' and f.file_path=x.file_path);
  return jsonb_build_object('ok',true,'companyId',p_company);
 end if;
 if p_action is null or p_action not in('prepare','finish','status') or not(p_payload?&array['draftId','sha256'])
  or jsonb_typeof(p_payload->'draftId') is distinct from 'string' or coalesce(p_payload->>'draftId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  or jsonb_typeof(p_payload->'sha256') is distinct from 'string' or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 did:=(p_payload->>'draftId')::uuid;sha:=p_payload->>'sha256';
 if did='00000000-0000-0000-0000-000000000000'::uuid then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 if p_action='prepare' then
  if (select count(*) from jsonb_object_keys(p_payload))<>9 or not(p_payload?&array['mimeType','size','width','height','documentType','plate','filename','draftId','sha256'])
   or coalesce(p_payload->>'mimeType','') not in('image/jpeg','image/png','image/webp') or coalesce(p_payload->>'documentType','') not in('registration','performance-1','performance-2')
   or jsonb_typeof(p_payload->'plate') is distinct from 'string' or coalesce(p_payload->>'plate','')!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$'
   or jsonb_typeof(p_payload->'filename') is distinct from 'string' or char_length(coalesce(p_payload->>'filename','')) not between 1 and 180 or btrim(p_payload->>'filename')='' or (p_payload->>'filename')~'[[:cntrl:]/\\]'
   or jsonb_typeof(p_payload->'size') is distinct from 'number' or coalesce(p_payload->>'size','')!~'^[1-9][0-9]{0,7}$'
   or jsonb_typeof(p_payload->'width') is distinct from 'number' or coalesce(p_payload->>'width','')!~'^[1-9][0-9]{0,4}$'
   or jsonb_typeof(p_payload->'height') is distinct from 'number' or coalesce(p_payload->>'height','')!~'^[1-9][0-9]{0,4}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  mime:=p_payload->>'mimeType';dtype:=p_payload->>'documentType';plate_value:=p_payload->>'plate';file_name:=p_payload->>'filename';sz:=(p_payload->>'size')::integer;w:=(p_payload->>'width')::integer;h:=(p_payload->>'height')::integer;
  if sz>5242880 or w>16384 or h>16384 or w::bigint*h>40000000 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  select * into r from snote_scanner_private.vehicle_links where draft_id=did for update;
  if found then
   if r.company_id<>p_company or r.actor_id<>p_actor or r.session_id<>p_session then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
   if r.source is distinct from p_payload then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
   if r.status='linked' and not exists(select 1 from public.zc_media m where m.company_id=p_company and m.owner_id=r.actor_id and m.id=r.media_id::text and m.car_id=r.car_id and m.file_path=r.file_path and m.group_name=r.group_name and m.mime_type=r.mime_type and m.file_size=r.file_size and m.meta->>'scannerDraftId'=r.draft_id::text and m.meta->>'scannerSourceSha256'=r.sha256) then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
   if r.status='prepared' and r.expires_at<=clock_timestamp() then update snote_scanner_private.vehicle_links set status='abandoned',reason='expired' where draft_id=did returning * into r;end if;
   return snote_scanner_private.link_value(r,true);
  end if;
  perform 1 from public.zc_datasets where company_id=p_company and dataset='cars' order by owner_id for share;
  target:=snote_scanner_private.link_target(p_company,plate_value);
  reason_value:=case when (target->>'count')::integer=0 then 'not-found' when (target->>'count')::integer<>1 or coalesce((target->>'idCount')::integer,0)<>1 then 'ambiguous' when target->>'carId' is null or char_length(target->>'carId') not between 1 and 200 or (target->>'carId')~'[[:cntrl:]]' then 'invalid-target' end;
  slot:=case dtype when 'registration' then 'registration' when 'performance-1' then 'inspection1' else 'inspection2' end;
  if reason_value is null and exists(select 1 from public.zc_media where company_id=p_company and car_id=target->>'carId' and group_name=slot) then reason_value:='existing-document';end if;
  if reason_value is null then media_value:=gen_random_uuid();path_value:=p_company::text||'/'||p_actor::text||'/'||snote_private.recycle_uri_component(target->>'carId')||'/'||media_value::text||case mime when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end;end if;
  insert into snote_scanner_private.vehicle_links(draft_id,company_id,actor_id,session_id,source,sha256,mime_type,file_size,document_type,plate,filename,group_name,status,reason,target_owner_id,car_id,media_id,file_path)
   values(did,p_company,p_actor,p_session,p_payload,sha,mime,sz,dtype,plate_value,file_name,slot,case when reason_value is null then 'prepared' else 'skipped' end,reason_value,
    case when reason_value is null then (target->>'ownerId')::uuid end,case when reason_value is null then target->>'carId' end,media_value,path_value) returning * into r;
  return snote_scanner_private.link_value(r,false);
 end if;
 if (select count(*) from jsonb_object_keys(p_payload))<>2 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 select * into r from snote_scanner_private.vehicle_links where draft_id=did for update;
 if not found then
  if p_action='status' then return jsonb_build_object('ok',true,'companyId',p_company,'draftId',did,'status','missing','reason',null,'duplicate',false,'plan',null);end if;
  raise exception 'SCANNER_CONFLICT' using errcode='40001';
 end if;
 if r.company_id<>p_company or r.actor_id<>p_actor or r.session_id<>p_session then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 if r.sha256<>sha then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if r.status='linked' and not exists(select 1 from public.zc_media m where m.company_id=p_company and m.owner_id=r.actor_id and m.id=r.media_id::text and m.car_id=r.car_id and m.file_path=r.file_path and m.group_name=r.group_name and m.mime_type=r.mime_type and m.file_size=r.file_size and m.meta->>'scannerDraftId'=r.draft_id::text and m.meta->>'scannerSourceSha256'=r.sha256) then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if p_action='status' or r.status<>'prepared' then return snote_scanner_private.link_value(r,true);end if;
 if r.expires_at<=clock_timestamp() then
  update snote_scanner_private.vehicle_links set status='abandoned',reason='expired' where draft_id=did returning * into r;
  return snote_scanner_private.link_value(r,false);
 end if;
 perform 1 from public.zc_datasets where company_id=p_company and dataset='cars' order by owner_id for share;
 target:=snote_scanner_private.link_target(p_company,r.plate);
 if (target->>'count')::integer<>1 or coalesce((target->>'idCount')::integer,0)<>1 or target->>'ownerId' is distinct from r.target_owner_id::text or target->>'carId' is distinct from r.car_id then reason_value:='vehicle-changed';
 elsif exists(select 1 from public.zc_media where company_id=p_company and car_id=r.car_id and group_name=r.group_name) then reason_value:='existing-document';end if;
 if reason_value is not null then
  update snote_scanner_private.vehicle_links set status='skipped',reason=reason_value,expires_at=clock_timestamp() where draft_id=did returning * into r;
  return snote_scanner_private.link_value(r,false);
 end if;
 select * into o from storage.objects where bucket_id='zc-vehicle-private' and name=r.file_path;
 if not found or o.metadata->>'mimetype' is distinct from r.mime_type or o.metadata->>'size' is distinct from r.file_size::text then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 -- auth.uid is absent from the service JWT. Existing guard permits only this
 -- service-side validated insert; ordinary browser upload permissions stay intact.
 insert into public.zc_media(company_id,owner_id,id,car_id,file_path,original_name,mime_type,file_size,group_name,meta)
 values(p_company,p_actor,r.media_id::text,r.car_id,r.file_path,r.filename,r.mime_type,r.file_size,r.group_name,jsonb_build_object('scannerDraftId',did,'scannerSourceSha256',r.sha256,'scannerDocumentType',r.document_type));
 update snote_scanner_private.vehicle_links set status='linked',linked_at=clock_timestamp() where draft_id=did returning * into r;
 return snote_scanner_private.link_value(r,false);
end$$;
create or replace function public.snote_scanner_link_v1(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$select snote_scanner_private.link_action(p_actor,p_session,p_company,p_action,p_payload);$$;
revoke all on function snote_scanner_private.link_plate(text),snote_scanner_private.link_target(uuid,text),snote_scanner_private.link_value(snote_scanner_private.vehicle_links,boolean),snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_link_v1(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_link_v1(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
