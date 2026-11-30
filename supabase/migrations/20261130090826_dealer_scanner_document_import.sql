-- A dealer may import only confirmed same-plate scanner documents into an
-- empty slot of their own unambiguous canonical company vehicle. Existing
-- scanner inbox reads, office permissions, Storage policies and Auth stay intact.
begin;
create schema if not exists snote_scanner_vehicle_private;
revoke all on schema snote_scanner_vehicle_private from public,anon,authenticated,service_role;
grant usage on schema snote_scanner_vehicle_private to authenticated,service_role;

create table if not exists snote_scanner_vehicle_private.imports(
 id uuid primary key,
 company_id uuid not null references public.zc_companies(id),
 actor_id uuid not null references auth.users(id),session_id uuid not null,
 car_id text not null check(char_length(car_id) between 1 and 200 and btrim(car_id)<>'' and car_id!~'[[:cntrl:]]'),
 plate text not null,
 scan_id uuid not null references snote_scanner_private.scans(id),
 source_revision integer not null check(source_revision>=1),
 source_sha256 text not null check(source_sha256~'^[a-f0-9]{64}$'),
 source_uploader_id uuid not null references auth.users(id),
 source jsonb not null check(jsonb_typeof(source)='object'),
 fingerprint jsonb not null check(jsonb_typeof(fingerprint)='object'),
 document_type text not null check(document_type in('registration','performance-1','performance-2')),
 group_name text not null check(group_name in('registration','inspection1','inspection2')),
 filename text not null check(char_length(filename) between 1 and 80 and filename!~'[[:cntrl:]/\\]'),
 status text not null check(status in('prepared','linked','skipped','abandoned')),
 reason text check(reason in('existing-document','expired')),
 media_id uuid,file_path text unique,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval'30 minutes',
 linked_at timestamptz,cleanup_token uuid,cleaned_at timestamptz,
 check((media_id is null)=(file_path is null)),
 check(status not in('prepared','linked') or media_id is not null),
 check(status<>'linked' or linked_at is not null),
 check(group_name=case document_type when 'registration' then 'registration' when 'performance-1' then 'inspection1' else 'inspection2' end)
);
create index if not exists scanner_vehicle_import_cleanup on snote_scanner_vehicle_private.imports(company_id,actor_id,expires_at) where status in('prepared','skipped','abandoned') and file_path is not null and cleaned_at is null;
create index if not exists scanner_vehicle_import_scan on snote_scanner_vehicle_private.imports(company_id,scan_id);
alter table snote_scanner_vehicle_private.imports enable row level security;
revoke all on table snote_scanner_vehicle_private.imports from public,anon,authenticated,service_role;
drop policy if exists scanner_vehicle_import_direct_deny on snote_scanner_vehicle_private.imports;
create policy scanner_vehicle_import_direct_deny on snote_scanner_vehicle_private.imports for all to anon,authenticated,service_role using(false) with check(false);
-- Search confirmed metadata directly before resolving the bounded source set.
create index if not exists scanner_vehicle_analysis_plate on snote_scanner_private.analyses(company_id,plate,scan_id)
 where document_type in('registration','performance-1') and plate_status='ready' and not needs_review and not plate_needs_review;
create index if not exists scanner_vehicle_performance2_plate on snote_scanner_private.vehicle_links(company_id,plate,draft_id) where document_type='performance-2';

create or replace function snote_scanner_vehicle_private.actor(p_actor uuid,p_session uuid,p_company uuid)
returns void language plpgsql set search_path='' as $$
begin
 if p_actor is null or p_session is null or p_company is null then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
 begin perform 1 from snote_operator_private.verified_session(p_actor,p_session);exception when insufficient_privilege then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end;
 perform 1 from public.zc_members m where m.user_id=p_actor and m.company_id=p_company and m.active and m.role='dealer' for share;
 if not found or exists(select 1 from snote_operator_private.operators o where o.user_id=p_actor) then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
 perform 1 from public.zc_companies c where c.id=p_company and not exists(select 1 from snote_operator_private.company_state s where s.company_id=c.id and s.archived) for share;
 if not found then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
end$$;
create or replace function snote_scanner_vehicle_private.context(p_company uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();s uuid;
begin
 if auth.jwt()->>'role' is distinct from 'authenticated' or auth.jwt()->>'is_anonymous'='true' or a is null then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
 s:=snote_operator_private.claim_session();perform snote_scanner_vehicle_private.actor(a,s,p_company);
 return jsonb_build_object('ok',true,'companyId',p_company,'actorId',a,'sessionId',s);
end$$;

create or replace function snote_scanner_vehicle_private.own_car(p_actor uuid,p_company uuid,p_car text,p_plate text)
returns void language plpgsql stable set search_path='' as $$
declare own_count integer;id_count integer;plate_count integer;
begin
 if p_car is null or char_length(p_car) not between 1 and 200 or btrim(p_car)='' or p_car in('.','..') or p_car~'[[:cntrl:]]'
  or p_plate is null or p_plate!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$' then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
 with cars as materialized(
  select d.owner_id,c from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c
  where d.company_id=p_company and d.dataset='cars' and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
 )select count(*)filter(where owner_id=p_actor and c->>'id'=p_car and snote_scanner_private.link_plate(c->>'plate')=p_plate),
  count(*)filter(where c->>'id'=p_car),count(*)filter(where snote_scanner_private.link_plate(c->>'plate')=p_plate)
 into own_count,id_count,plate_count from cars;
 if own_count<>1 or id_count<>1 or plate_count<>1 or exists(select 1 from snote_private.recycle_bin b where b.company_id=p_company and b.car_id=p_car and b.kind='vehicle' and b.restored_at is null) then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
end$$;

create or replace function snote_scanner_vehicle_private.document_filename(p_scan snote_scanner_private.scans,p_type text,p_plate text)
returns text language sql stable strict set search_path='' as $$
 select (case p_type when 'registration' then '자동차등록증' when 'performance-1' then '성능기록부 1장' when 'performance-2' then '성능기록부 2장' end)||p_plate||'(스캔'||to_char(p_scan.created_at at time zone 'Asia/Seoul','YYYY-MM-DD')||')'||
  case p_scan.mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' end;
$$;

-- Only server-verified current analysis or an exact immutable performance-two
-- draft receipt may establish a source plate; OCR text is never returned/stored.
create or replace function snote_scanner_vehicle_private.document_source(p_scan snote_scanner_private.scans)
returns jsonb language plpgsql stable set search_path='' as $$
declare a snote_scanner_private.analyses;l snote_scanner_private.vehicle_links;q snote_scanner_private.requests;dtype text;slot text;plate_value text;basis jsonb;has_analysis boolean;
begin
 if p_scan.stage<>'active' or p_scan.deleted_at is not null or p_scan.revision<1 or p_scan.width not between 1 and 16384 or p_scan.height not between 1 and 16384 or p_scan.width::bigint*p_scan.height>40000000 then return null;end if;
 select * into q from snote_scanner_private.requests x where x.id=p_scan.request_id and x.company_id=p_scan.company_id and x.action='upload';if not found then return null;end if;
 select * into a from snote_scanner_private.analyses x where x.scan_id=p_scan.id and x.company_id=p_scan.company_id and x.source_revision=p_scan.revision and x.source_sha256=p_scan.sha256;
 has_analysis:=found;
 if has_analysis and a.document_type in('registration','performance-1') and not a.needs_review and a.orientation<>'unknown' and a.plate_status='ready' and not a.plate_needs_review and a.plate is not null then
  dtype:=a.document_type;plate_value:=a.plate;basis:=jsonb_build_object('kind','analysis','analysis',snote_scanner_private.analysis_value(a));
 else
  if has_analysis and (a.document_type<>'performance-2' or a.needs_review or a.orientation='unknown') then return null;end if;
  select * into l from snote_scanner_private.vehicle_links x where x.draft_id=p_scan.request_id and x.company_id=p_scan.company_id and x.actor_id=q.actor_id and x.session_id=q.session_id and x.document_type='performance-2'
   and x.sha256=p_scan.sha256 and x.mime_type=p_scan.mime_type and x.file_size=p_scan.file_size and x.filename=p_scan.filename
   and x.source=jsonb_build_object('draftId',p_scan.request_id,'sha256',p_scan.sha256,'mimeType',p_scan.mime_type,'size',p_scan.file_size,'width',p_scan.width,'height',p_scan.height,'documentType','performance-2','plate',x.plate,'filename',p_scan.filename);
  if not found then return null;end if;
  dtype:='performance-2';plate_value:=l.plate;basis:=jsonb_build_object('kind','receipt','source',l.source,'analysis',case when has_analysis then snote_scanner_private.analysis_value(a) else null end);
 end if;
 if plate_value!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$' then return null;end if;
 slot:=case dtype when 'registration' then 'registration' when 'performance-1' then 'inspection1' else 'inspection2' end;
 return jsonb_build_object('id',p_scan.id,'revision',p_scan.revision,'path',p_scan.file_path,'sha256',p_scan.sha256,'mimeType',p_scan.mime_type,'size',p_scan.file_size,'width',p_scan.width,'height',p_scan.height,'createdAt',to_char(p_scan.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'documentType',dtype,'group',slot,'plate',plate_value,'filename',snote_scanner_vehicle_private.document_filename(p_scan,dtype,plate_value),'basis',basis,'uploaderId',q.actor_id);
end$$;

create or replace function snote_scanner_vehicle_private.candidate(p_source jsonb)
returns jsonb language sql immutable strict set search_path='' as $$
 select jsonb_build_object('id',p_source->'id','revision',p_source->'revision','documentType',p_source->'documentType','group',p_source->'group','plate',p_source->'plate','filename',p_source->'filename','mimeType',p_source->'mimeType','size',p_source->'size','createdAt',p_source->'createdAt');
$$;

create or replace function snote_scanner_vehicle_private.result(p_row snote_scanner_vehicle_private.imports,p_duplicate boolean)
returns jsonb language sql stable strict set search_path='' as $$
 select jsonb_build_object('ok',true,'companyId',p_row.company_id,'ownerId',p_row.actor_id,'carId',p_row.car_id,'plate',p_row.plate,'requestId',p_row.id,'id',p_row.scan_id,'revision',p_row.source_revision,'documentType',p_row.document_type,'group',p_row.group_name,
  'status',p_row.status,'reason',p_row.reason,'duplicate',p_duplicate,
  'plan',case when p_row.status in('prepared','linked') then jsonb_build_object('mediaId',p_row.media_id,'path',p_row.file_path,'bucket','zc-vehicle-private','mimeType',p_row.source->'mimeType','size',p_row.source->'size','sha256',p_row.source_sha256,'ownerId',p_row.actor_id,'uploaderId',p_row.actor_id,'carId',p_row.car_id,'group',p_row.group_name,'filename',p_row.filename,'plate',p_row.plate) else null end,
  'source',jsonb_build_object('id',p_row.scan_id,'revision',p_row.source_revision,'path',p_row.source->'path','sha256',p_row.source_sha256,'mimeType',p_row.source->'mimeType','size',p_row.source->'size','width',p_row.source->'width','height',p_row.source->'height','createdAt',p_row.source->'createdAt'));
$$;

create or replace function snote_scanner_vehicle_private.action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_scanner_vehicle_private.imports;s snote_scanner_private.scans;raw jsonb;src jsonb;rid uuid;sid uuid;expected integer;car_value text;plate_value text;dtype text;slot text;reason_value text;existing boolean;media_value uuid;path_value text;token uuid;files jsonb:='[]'::jsonb;items jsonb:='[]'::jsonb;occupied jsonb:='[]'::jsonb;more boolean:=false;o storage.objects;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
 perform snote_scanner_vehicle_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
 if p_action='list' then
  if (select count(*) from jsonb_object_keys(p_payload))<>2 or not(p_payload?&array['carId','plate']) or jsonb_typeof(p_payload->'carId') is distinct from 'string' or jsonb_typeof(p_payload->'plate') is distinct from 'string' then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  car_value:=p_payload->>'carId';plate_value:=p_payload->>'plate';
  perform 1 from public.zc_datasets d where d.company_id=p_company and d.dataset='cars' order by d.owner_id for share;
  perform snote_scanner_vehicle_private.own_car(p_actor,p_company,car_value,plate_value);
  select coalesce(jsonb_agg(g order by ordinal),'[]'::jsonb) into occupied from unnest(array['registration','inspection1','inspection2'])with ordinality x(g,ordinal) where exists(select 1 from public.zc_media m where m.company_id=p_company and m.car_id=car_value and m.group_name=g);
  with source_ids as materialized(
   select a.scan_id id from snote_scanner_private.analyses a where a.company_id=p_company and a.plate=plate_value and a.document_type in('registration','performance-1') and a.plate_status='ready' and not a.needs_review and not a.plate_needs_review
   union select s2.id from snote_scanner_private.vehicle_links l join snote_scanner_private.scans s2 on s2.request_id=l.draft_id and s2.company_id=l.company_id where l.company_id=p_company and l.plate=plate_value and l.document_type='performance-2'
  ),sources as materialized(
   select snote_scanner_vehicle_private.document_source(s2) source,s2.created_at,s2.id from source_ids i join snote_scanner_private.scans s2 on s2.id=i.id where s2.company_id=p_company and s2.stage='active' and s2.deleted_at is null
  ),eligible as materialized(
   select *,row_number()over(partition by source->>'group' order by created_at desc,id desc) position from sources where source is not null and source->>'plate'=plate_value and not(occupied ? (source->>'group'))
  )select coalesce((select jsonb_agg(snote_scanner_vehicle_private.candidate(source)order by case source->>'group' when 'registration' then 1 when 'inspection1' then 2 else 3 end,created_at desc,id desc)from eligible where position<=5),'[]'::jsonb),exists(select 1 from eligible where position>5) into items,more;
  return jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_actor,'carId',car_value,'plate',plate_value,'candidates',items,'existingGroups',occupied,'truncated',more);
 end if;
 perform snote_private.recycle_lock(p_company);
 if p_action='cleanup_claim' then
  if p_payload<>'{}'::jsonb then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  for r in select x.* from snote_scanner_vehicle_private.imports x where x.company_id=p_company and x.actor_id=p_actor and x.status in('prepared','skipped','abandoned') and x.file_path is not null and x.cleaned_at is null and x.expires_at<=clock_timestamp()
   and not exists(select 1 from public.zc_media m where m.file_path=x.file_path) and not exists(select 1 from snote_private.recycle_files f where f.bucket_id='zc-vehicle-private' and f.file_path=x.file_path)
   order by x.expires_at,x.id limit 5 for update skip locked loop
   token:=gen_random_uuid();update snote_scanner_vehicle_private.imports set status='abandoned',reason=coalesce(reason,'expired'),cleanup_token=token,expires_at=clock_timestamp()+interval'5 minutes' where id=r.id;
   files:=files||jsonb_build_array(jsonb_build_object('requestId',r.id,'path',r.file_path,'token',token));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'files',files);
 end if;
 if p_action='cleanup_finish' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload?&array['requestId','token','success']) or jsonb_typeof(p_payload->'requestId') is distinct from 'string' or coalesce(p_payload->>'requestId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or jsonb_typeof(p_payload->'token') is distinct from 'string' or coalesce(p_payload->>'token','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or jsonb_typeof(p_payload->'success') is distinct from 'boolean' then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  rid:=(p_payload->>'requestId')::uuid;token:=(p_payload->>'token')::uuid;
  update snote_scanner_vehicle_private.imports x set cleaned_at=case when (p_payload->>'success')::boolean then clock_timestamp() end,cleanup_token=null,expires_at=clock_timestamp()+interval'5 minutes'
   where x.id=rid and x.company_id=p_company and x.actor_id=p_actor and x.status='abandoned' and x.cleanup_token=token
   and not exists(select 1 from public.zc_media m where m.file_path=x.file_path) and not exists(select 1 from snote_private.recycle_files f where f.bucket_id='zc-vehicle-private' and f.file_path=x.file_path);
  return jsonb_build_object('ok',true,'companyId',p_company);
 end if;
 if p_action is null or p_action not in('prepare','source','finish','status') or jsonb_typeof(p_payload->'requestId') is distinct from 'string' or coalesce(p_payload->>'requestId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
 rid:=(p_payload->>'requestId')::uuid;if rid='00000000-0000-0000-0000-000000000000'::uuid then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
 select * into r from snote_scanner_vehicle_private.imports x where x.id=rid for update;existing:=found;
 if existing and (r.company_id<>p_company or r.actor_id<>p_actor or r.session_id<>p_session) then raise exception 'SCANNER_IMPORT_FORBIDDEN' using errcode='42501';end if;
 if p_action='prepare' then
  if (select count(*) from jsonb_object_keys(p_payload))<>7 or not(p_payload?&array['requestId','carId','plate','id','revision','documentType','group'])
   or jsonb_typeof(p_payload->'carId') is distinct from 'string' or jsonb_typeof(p_payload->'plate') is distinct from 'string'
   or jsonb_typeof(p_payload->'id') is distinct from 'string' or coalesce(p_payload->>'id','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or jsonb_typeof(p_payload->'revision') is distinct from 'number' or coalesce(p_payload->>'revision','')!~'^[1-9][0-9]{0,9}$'
   or jsonb_typeof(p_payload->'documentType') is distinct from 'string' or coalesce(p_payload->>'documentType','') not in('registration','performance-1','performance-2')
   or jsonb_typeof(p_payload->'group') is distinct from 'string' or (p_payload->>'group') is distinct from (case p_payload->>'documentType' when 'registration' then 'registration' when 'performance-1' then 'inspection1' else 'inspection2' end) then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  sid:=(p_payload->>'id')::uuid;car_value:=p_payload->>'carId';plate_value:=p_payload->>'plate';dtype:=p_payload->>'documentType';slot:=p_payload->>'group';
  begin expected:=(p_payload->>'revision')::integer;exception when others then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end;
  if sid='00000000-0000-0000-0000-000000000000'::uuid or expected<1 then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  if existing and r.fingerprint is distinct from p_payload then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
 else
  if (select count(*) from jsonb_object_keys(p_payload))<>1 then raise exception 'SCANNER_IMPORT_INVALID' using errcode='22023';end if;
  if not existing then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
  sid:=r.scan_id;expected:=r.source_revision;car_value:=r.car_id;plate_value:=r.plate;dtype:=r.document_type;slot:=r.group_name;
 end if;
 perform 1 from public.zc_datasets d where d.company_id=p_company and d.dataset='cars' order by d.owner_id for share;
 perform snote_scanner_vehicle_private.own_car(p_actor,p_company,car_value,plate_value);
 select * into s from snote_scanner_private.scans x where x.id=sid and x.company_id=p_company and x.revision=expected and x.stage='active' and x.deleted_at is null for share;
 if not found then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
 -- Hold current proof rows through publication; an explicit reclassification,
 -- deletion or receipt/source mismatch cannot be reinterpreted mid-transfer.
 perform 1 from snote_scanner_private.analyses a where a.scan_id=s.id for share;
 perform 1 from snote_scanner_private.vehicle_links l where l.draft_id=s.request_id for share;
 src:=snote_scanner_vehicle_private.document_source(s);
 if src is null or src->>'plate' is distinct from plate_value or src->>'documentType' is distinct from dtype or src->>'group' is distinct from slot or (existing and r.source is distinct from src) then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
 if not existing then
  if (select count(*) from snote_scanner_vehicle_private.imports x where x.company_id=p_company and x.status='prepared' and x.expires_at>clock_timestamp())>=20 then raise exception 'SCANNER_IMPORT_BUSY' using errcode='54000';end if;
  reason_value:=case when exists(select 1 from public.zc_media m where m.company_id=p_company and m.car_id=car_value and m.group_name=slot) then 'existing-document' end;
  if reason_value is null then media_value:=gen_random_uuid();path_value:=p_company::text||'/'||p_actor::text||'/'||snote_private.recycle_uri_component(car_value)||'/'||media_value::text||case s.mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end;end if;
  insert into snote_scanner_vehicle_private.imports(id,company_id,actor_id,session_id,car_id,plate,scan_id,source_revision,source_sha256,source_uploader_id,source,fingerprint,document_type,group_name,filename,status,reason,media_id,file_path)
   values(rid,p_company,p_actor,p_session,car_value,plate_value,s.id,s.revision,s.sha256,(src->>'uploaderId')::uuid,src,p_payload,dtype,slot,src->>'filename',case when reason_value is null then 'prepared' else 'skipped' end,reason_value,media_value,path_value) returning * into r;
  return snote_scanner_vehicle_private.result(r,false);
 end if;
 if r.status='linked' then
  if not exists(select 1 from public.zc_media m where m.company_id=p_company and m.owner_id=p_actor and m.id=r.media_id::text and m.car_id=r.car_id and m.file_path=r.file_path and m.group_name=r.group_name and m.mime_type=s.mime_type and m.file_size=s.file_size and m.meta->>'scannerImportId'=r.id::text and m.meta->>'scannerSourceId'=s.id::text and m.meta->>'scannerSourceSha256'=s.sha256) then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
  return snote_scanner_vehicle_private.result(r,true);
 end if;
 if r.status='skipped' then return snote_scanner_vehicle_private.result(r,true);end if;
 if r.status<>'prepared' or r.expires_at<=clock_timestamp() then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
 if exists(select 1 from public.zc_media m where m.company_id=p_company and m.car_id=r.car_id and m.group_name=r.group_name) then
  update snote_scanner_vehicle_private.imports set status='skipped',reason='existing-document',expires_at=clock_timestamp() where id=r.id returning * into r;
  return snote_scanner_vehicle_private.result(r,false);
 end if;
 if p_action in('prepare','source','status') then return snote_scanner_vehicle_private.result(r,true);end if;
 select * into o from storage.objects where bucket_id='zc-vehicle-private' and name=r.file_path;
 if not found or o.metadata->>'mimetype' is distinct from s.mime_type or jsonb_typeof(o.metadata->'size') is distinct from 'number' or o.metadata->>'size' is distinct from s.file_size::text then raise exception 'SCANNER_IMPORT_CONFLICT' using errcode='40001';end if;
 insert into public.zc_media(company_id,owner_id,id,car_id,file_path,original_name,mime_type,file_size,group_name,meta)
  values(p_company,p_actor,r.media_id::text,r.car_id,r.file_path,r.filename,s.mime_type,s.file_size,r.group_name,jsonb_build_object('scannerImportId',r.id,'scannerSourceId',s.id,'scannerSourceSha256',s.sha256,'scannerDocumentType',r.document_type,'scannerSourceUploaderId',r.source_uploader_id));
 update snote_scanner_vehicle_private.imports set status='linked',linked_at=clock_timestamp() where id=r.id returning * into r;
 return snote_scanner_vehicle_private.result(r,false);
end$$;

-- Office transmission ticks also recognize this exact scan's live dealer import.
create or replace function snote_scanner_private.transfer_item(p_scan snote_scanner_private.scans)
returns jsonb language plpgsql stable set search_path='' as $$
declare a snote_scanner_private.analyses;dtype text;slot text;plate_value text;dealer text;state text;target jsonb;owner_value uuid;car_value text;linked boolean:=false;
begin
 select * into a from snote_scanner_private.analyses x where x.scan_id=p_scan.id and x.company_id=p_scan.company_id and x.source_revision=p_scan.revision and x.source_sha256=p_scan.sha256;
 dtype:=coalesce(a.document_type,'unclassified');
 slot:=case dtype when 'registration' then 'registration' when 'performance-1' then 'inspection1' end;
 plate_value:=a.plate;
 if slot is null then state:='not-applicable';
 elsif a.needs_review or a.orientation='unknown' or a.plate_status<>'ready' or a.plate_needs_review or plate_value is null then state:='review';
 else
  target:=snote_scanner_private.link_target(p_scan.company_id,plate_value);
  if (target->>'count')::integer=0 then state:='unmatched';
  elsif (target->>'count')::integer<>1 or coalesce((target->>'idCount')::integer,0)<>1 then state:='ambiguous';
  elsif target->>'carId' is null or char_length(target->>'carId') not between 1 and 200 or (target->>'carId')~'[[:cntrl:]]' then state:='unmatched';
  else
   owner_value:=(target->>'ownerId')::uuid;car_value:=target->>'carId';
   select left(regexp_replace(coalesce(nullif(btrim(m.display_name),''),'이전 직원'),'[[:cntrl:]]','','g'),120) into dealer from public.zc_members m where m.user_id=owner_value and m.company_id=p_scan.company_id;
   dealer:=coalesce(nullif(btrim(dealer),''),'이전 직원');
   select exists(
    select 1 from snote_scanner_private.transfer_requests t
    join snote_scanner_private.vehicle_links l on l.draft_id=t.id and l.company_id=t.company_id and l.actor_id=t.actor_id and l.session_id=t.session_id and l.status='linked'
    join public.zc_media m on m.company_id=l.company_id and m.owner_id=l.actor_id and m.id=l.media_id::text and m.car_id=l.car_id and m.file_path=l.file_path and m.group_name=l.group_name and m.mime_type=l.mime_type and m.file_size=l.file_size
      and m.meta->>'scannerDraftId'=l.draft_id::text and m.meta->>'scannerSourceSha256'=l.sha256
    where t.company_id=p_scan.company_id and t.scan_id=p_scan.id and t.source_revision=p_scan.revision and t.source_sha256=p_scan.sha256
     and t.analysis=snote_scanner_private.analysis_value(a) and t.target_owner_id=owner_value and t.car_id=car_value
     and l.target_owner_id=owner_value and l.car_id=car_value and l.group_name=slot and l.document_type=dtype and l.plate=plate_value and l.sha256=p_scan.sha256
   ) or exists(
    select 1 from snote_scanner_private.vehicle_links l
    join public.zc_media m on m.company_id=l.company_id and m.owner_id=l.actor_id and m.id=l.media_id::text and m.car_id=l.car_id and m.file_path=l.file_path and m.group_name=l.group_name and m.mime_type=l.mime_type and m.file_size=l.file_size
      and m.meta->>'scannerDraftId'=l.draft_id::text and m.meta->>'scannerSourceSha256'=l.sha256
    where l.draft_id=p_scan.request_id and l.company_id=p_scan.company_id and l.status='linked' and l.sha256=p_scan.sha256
     and l.target_owner_id=owner_value and l.car_id=car_value and l.group_name=slot and l.document_type=dtype and l.plate=plate_value
   ) or exists(
    select 1 from snote_scanner_vehicle_private.imports i
    join public.zc_media m on m.company_id=i.company_id and m.owner_id=i.actor_id and m.id=i.media_id::text and m.file_path=i.file_path and m.car_id=i.car_id and m.group_name=i.group_name and m.mime_type=p_scan.mime_type and m.file_size=p_scan.file_size
     and m.meta->>'scannerImportId'=i.id::text and m.meta->>'scannerSourceId'=p_scan.id::text and m.meta->>'scannerSourceSha256'=p_scan.sha256
     and m.meta->>'scannerDocumentType'=dtype and m.meta->>'scannerSourceUploaderId'=i.source_uploader_id::text
    where i.company_id=p_scan.company_id and i.scan_id=p_scan.id and i.source_revision=p_scan.revision and i.source_sha256=p_scan.sha256 and i.status='linked'
     and i.document_type=dtype and i.group_name=slot and i.plate=plate_value and i.actor_id=owner_value and i.car_id=car_value
     and i.source->'basis'->>'kind'='analysis' and i.source->'basis'->'analysis'=snote_scanner_private.analysis_value(a)
     and i.source->>'uploaderId'=i.source_uploader_id::text
     and exists(select 1 from snote_scanner_private.requests q where q.id=p_scan.request_id and q.company_id=p_scan.company_id and q.actor_id=i.source_uploader_id)
   ) into linked;
   state:=case when linked then 'linked' when exists(select 1 from public.zc_media m where m.company_id=p_scan.company_id and m.car_id=car_value and m.group_name=slot) then 'existing' else 'ready' end;
  end if;
 end if;
 return jsonb_build_object('id',p_scan.id,'revision',p_scan.revision,'documentType',dtype,'group',slot,'plate',plate_value,'dealerName',dealer,'status',state,'targetOwnerId',owner_value,'carId',car_value);
end$$;


create or replace function public.snote_scanner_vehicle_context(p_company uuid)
returns jsonb language sql security invoker set search_path='' as $$select snote_scanner_vehicle_private.context(p_company);$$;
create or replace function public.snote_scanner_vehicle_import_v1(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$select snote_scanner_vehicle_private.action(p_actor,p_session,p_company,p_action,p_payload);$$;
revoke all on function snote_scanner_vehicle_private.actor(uuid,uuid,uuid),snote_scanner_vehicle_private.context(uuid),snote_scanner_vehicle_private.own_car(uuid,uuid,text,text),snote_scanner_vehicle_private.document_filename(snote_scanner_private.scans,text,text),snote_scanner_vehicle_private.document_source(snote_scanner_private.scans),snote_scanner_vehicle_private.candidate(jsonb),snote_scanner_vehicle_private.result(snote_scanner_vehicle_private.imports,boolean),snote_scanner_vehicle_private.action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_vehicle_context(uuid),public.snote_scanner_vehicle_import_v1(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_scanner_vehicle_private.context(uuid),public.snote_scanner_vehicle_context(uuid) to authenticated;
grant execute on function snote_scanner_vehicle_private.action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_vehicle_import_v1(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
