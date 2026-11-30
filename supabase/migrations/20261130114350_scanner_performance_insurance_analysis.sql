-- Insurance-confirmation classification/plate metadata only. It has no vehicle
-- document slot and never renames the immutable scanner image or upload ACK.
begin;
alter table snote_scanner_private.analyses drop constraint if exists analyses_document_type_check;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_scope_v2280;
alter table snote_scanner_private.analyses drop constraint if exists analyses_check2;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_type_v2282;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_scope_v2282;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_ready_v2282;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_insurance_scope_v2282;
alter table snote_scanner_private.analyses add constraint scanner_analysis_document_type_v2282
 check(document_type in('registration','performance-1','performance-2','performance-insurance','unclassified'));
alter table snote_scanner_private.analyses add constraint scanner_analysis_document_scope_v2282
 check(document_type in('registration','performance-1','performance-insurance') or (plate is null and not plate_needs_review and plate_status='not-applicable' and filename is null));
alter table snote_scanner_private.analyses add constraint scanner_analysis_ready_v2282
 check(plate_status<>'ready' or (plate is not null and not plate_needs_review and ((document_type='performance-insurance' and filename is null) or (document_type<>'performance-insurance' and filename is not null))));
alter table snote_scanner_private.analyses add constraint scanner_analysis_insurance_scope_v2282
 check(document_type<>'performance-insurance' or (filename is null and ((plate_status='ready' and plate is not null and not plate_needs_review and not needs_review and orientation<>'unknown') or (plate_status in('review','error') and plate is null and plate_needs_review))));

create or replace function snote_scanner_private.analysis_value(p_row snote_scanner_private.analyses)
returns jsonb language sql immutable strict set search_path='' as $$
 select jsonb_build_object(
  'documentType',p_row.document_type,
  'label',case p_row.document_type when 'registration' then '자동차 등록증' when 'performance-1' then '자동차 성능지 1장' when 'performance-2' then '자동차 성능지 2장' when 'performance-insurance' then '성능기록부 보험확인서' else '미분류' end,
  'rotation',p_row.rotation,'orientation',p_row.orientation,'needsReview',p_row.needs_review,
  'plate',p_row.plate,'plateNeedsReview',p_row.plate_needs_review,'plateStatus',p_row.plate_status,'filename',p_row.filename
 );
$$;

-- Only v2282 callers see the new kind. Old workers/tabs receive the same
-- nine-field unclassified shape, while the stored confirmed result stays intact.
create or replace function snote_scanner_private.analysis_wire_value(p_row snote_scanner_private.analyses,p_format text)
returns jsonb language sql stable strict set search_path='' as $$
 select case
 when p_row.document_type='performance-insurance' and p_format<>'v2282' then snote_scanner_private.analysis_value(p_row)||jsonb_build_object('documentType','unclassified','label','미분류','needsReview',true,'plate',null,'plateNeedsReview',false,'plateStatus','not-applicable','filename',null)
 when p_row.document_type='performance-insurance' then snote_scanner_private.analysis_value(p_row)
 else snote_scanner_private.analysis_response(p_row,p_format in('v2280','v2282')) end;
$$;

create or replace function snote_scanner_private.analysis_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s snote_scanner_private.scans;a snote_scanner_private.analyses;sid uuid;ids uuid[];raw jsonb;v jsonb;answer jsonb:='{}'::jsonb;
 dtype text;turn integer;direction text;review boolean;plate_value text;plate_review boolean;plate_state text;file_value text;canonical_label text;
 extended boolean;preserve boolean:=false;modern boolean:=false;wire_format text:='';explicit_reclassify boolean:=false;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 if p_payload?'format' then
  if jsonb_typeof(p_payload->'format') is distinct from 'string' or p_payload->>'format' not in('v2280','v2282') then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  wire_format:=p_payload->>'format';modern:=true;p_payload:=p_payload-'format';
 end if;
 if p_payload?'reclassify' then
  if wire_format<>'v2282' or p_action is distinct from 'save' or jsonb_typeof(p_payload->'reclassify') is distinct from 'boolean' or p_payload->'reclassify'<>'true'::jsonb then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  explicit_reclassify:=true;p_payload:=p_payload-'reclassify';
 end if;
 if p_action='list' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or jsonb_typeof(p_payload->'ids') is distinct from 'array' or jsonb_array_length(p_payload->'ids')>30 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  ids:='{}'::uuid[];
  for raw in select value from jsonb_array_elements(p_payload->'ids') loop
   if jsonb_typeof(raw)<>'string' or (raw#>>'{}')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
   sid:=(raw#>>'{}')::uuid;
   if sid='00000000-0000-0000-0000-000000000000'::uuid or sid=any(ids) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
   ids:=array_append(ids,sid);
  end loop;
  for s in select x.* from snote_scanner_private.scans x where x.company_id=p_company and x.id=any(ids) and x.stage='active' and x.deleted_at is null order by x.id for share loop
   select * into a from snote_scanner_private.analyses x where x.scan_id=s.id and x.company_id=p_company and x.source_revision=s.revision and x.source_sha256=s.sha256;
   if found then answer:=answer||jsonb_build_object(s.id::text,snote_scanner_private.analysis_wire_value(a,wire_format));end if;
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'analyses',answer);
 end if;
 if p_action not in('get','save') or not(p_payload?&array['id','revision','sha256']) or (select count(*) from jsonb_object_keys(p_payload))<>(case when p_action='save' then 4 else 3 end)
  or jsonb_typeof(p_payload->'id') is distinct from 'string' or coalesce(p_payload->>'id','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  or jsonb_typeof(p_payload->'revision') is distinct from 'number' or coalesce(p_payload->>'revision','')!~'^[1-9][0-9]{0,8}$'
  or jsonb_typeof(p_payload->'sha256') is distinct from 'string' or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 sid:=(p_payload->>'id')::uuid;
 if sid='00000000-0000-0000-0000-000000000000'::uuid then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 -- Match document linking/import lock order before any source/analysis locks.
 if p_action='save' then perform snote_private.recycle_lock(p_company);end if;
 select * into s from snote_scanner_private.scans x where x.id=sid and x.company_id=p_company and x.stage='active' and x.deleted_at is null for share;
 if not found or s.revision::text is distinct from p_payload->>'revision' or s.sha256 is distinct from p_payload->>'sha256' then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if p_action='get' then
  select * into a from snote_scanner_private.analyses x where x.scan_id=s.id and x.company_id=p_company and x.source_revision=s.revision and x.source_sha256=s.sha256;
  return jsonb_build_object('ok',true,'companyId',p_company,'analysis',case when found then snote_scanner_private.analysis_wire_value(a,wire_format) else null end,
   'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
 end if;
 v:=p_payload->'analysis';
 if v is null or jsonb_typeof(v)<>'object' or not(v?&array['documentType','rotation','orientation','needsReview'])
  or exists(select 1 from jsonb_object_keys(v) k where k not in('documentType','label','rotation','orientation','needsReview','plate','plateNeedsReview','plateStatus','filename'))
  or coalesce(v->>'documentType','') not in('registration','performance-1','performance-2','performance-insurance','unclassified')
  or jsonb_typeof(v->'rotation') is distinct from 'number' or coalesce(v->>'rotation','') not in('0','90','180','270')
  or coalesce(v->>'orientation','') not in('portrait','landscape','square','unknown') or jsonb_typeof(v->'needsReview') is distinct from 'boolean' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 dtype:=v->>'documentType';turn:=(v->>'rotation')::integer;direction:=v->>'orientation';review:=(v->>'needsReview')::boolean;
 if dtype='performance-insurance' and wire_format<>'v2282' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 canonical_label:=case dtype when 'registration' then '자동차 등록증' when 'performance-1' then '자동차 성능지 1장' when 'performance-2' then '자동차 성능지 2장' when 'performance-insurance' then '성능기록부 보험확인서' else '미분류' end;
 if v?'label' and (jsonb_typeof(v->'label') is distinct from 'string' or v->>'label' is distinct from canonical_label) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 extended:=v?'plate' or v?'plateNeedsReview' or v?'plateStatus';
 if extended then
  if not(v?&array['plate','plateNeedsReview','plateStatus']) or jsonb_typeof(v->'plateNeedsReview') is distinct from 'boolean'
   or jsonb_typeof(v->'plateStatus') is distinct from 'string' or coalesce(v->>'plateStatus','') not in('pending','ready','review','error','not-applicable')
   or (v->'plate'<>'null'::jsonb and (jsonb_typeof(v->'plate') is distinct from 'string' or (v->>'plate')!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$')) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  plate_value:=v->>'plate';plate_review:=(v->>'plateNeedsReview')::boolean;plate_state:=v->>'plateStatus';
  if dtype not in('registration','performance-1','performance-insurance') and (plate_value is not null or plate_review or plate_state<>'not-applicable')
   or dtype='performance-insurance' and (plate_state not in('ready','review','error') or (plate_state='ready' and (review or direction='unknown')))
   or dtype in('registration','performance-1','performance-insurance') and not(not modern and dtype='performance-1' and plate_state='not-applicable' and plate_value is null and not plate_review) and (plate_state='not-applicable' or plate_state='ready' and (plate_value is null or plate_review) or plate_state<>'ready' and (plate_value is not null or not plate_review)) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 else
  plate_value:=null;plate_review:=dtype in('registration','performance-insurance') or (modern and dtype='performance-1');plate_state:=case when dtype='performance-insurance' then 'review' when dtype='registration' or (modern and dtype='performance-1') then 'pending' else 'not-applicable' end;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('snote-scanner-analysis:'||s.id::text,0));
 select * into a from snote_scanner_private.analyses x where x.scan_id=s.id for update;
 -- A retry of an older classification/proof cannot downgrade an already
 -- confirmed insurance kind into a transferable document. Only an explicit
 -- modern reanalysis may replace that kind for this immutable source.
 if found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type='performance-insurance' and dtype<>'performance-insurance' and not explicit_reclassify then
  return jsonb_build_object('ok',true,'companyId',p_company,'analysis',snote_scanner_private.analysis_wire_value(a,wire_format),
   'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
 end if;
 preserve:=found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1','performance-insurance') and (not extended or plate_state='pending' or (not modern and dtype='performance-1' and plate_state='not-applicable'))
  and not(dtype='performance-insurance' and (review or direction='unknown' or explicit_reclassify));
 if preserve then plate_value:=a.plate;plate_review:=a.plate_needs_review;plate_state:=a.plate_status;end if;
 -- A different confirmed result for exactly the same source is a conflict to
 -- review, never an arbitrary last-writer choice or a silently renamed file.
 if found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1','performance-insurance') and a.plate_status='ready' and plate_state='ready' and a.plate is distinct from plate_value then
  plate_value:=null;plate_review:=true;plate_state:='review';
 end if;
 file_value:=case when dtype in('registration','performance-1') and plate_state='ready' then snote_scanner_private.document_filename(s,dtype,plate_value) end;
 if v?'filename' and v->'filename'<>'null'::jsonb and (jsonb_typeof(v->'filename') is distinct from 'string' or (v->>'filename' is distinct from file_value and not(not modern and dtype='registration' and plate_state='ready' and v->>'filename'='스캔-'||to_char(s.created_at at time zone 'Asia/Seoul','YYYYMMDD')||'자동차등록증'||plate_value||'.jpg'))) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 insert into snote_scanner_private.analyses(scan_id,company_id,source_revision,source_sha256,document_type,rotation,orientation,needs_review,plate,plate_needs_review,plate_status,filename)
 values(s.id,p_company,s.revision,s.sha256,dtype,turn,direction,review,plate_value,plate_review,plate_state,file_value)
 on conflict(scan_id) do update set company_id=excluded.company_id,source_revision=excluded.source_revision,source_sha256=excluded.source_sha256,document_type=excluded.document_type,
 rotation=excluded.rotation,orientation=excluded.orientation,needs_review=excluded.needs_review,plate=excluded.plate,plate_needs_review=excluded.plate_needs_review,plate_status=excluded.plate_status,filename=excluded.filename,updated_at=clock_timestamp()
 returning * into a;
 return jsonb_build_object('ok',true,'companyId',p_company,'analysis',snote_scanner_private.analysis_wire_value(a,wire_format),
  'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
end$$;


create or replace function snote_scanner_private.transfer_item(p_scan snote_scanner_private.scans)
returns jsonb language plpgsql stable set search_path='' as $$
declare a snote_scanner_private.analyses;dtype text;slot text;plate_value text;dealer text;state text;target jsonb;owner_value uuid;car_value text;linked boolean:=false;
begin
 select * into a from snote_scanner_private.analyses x where x.scan_id=p_scan.id and x.company_id=p_scan.company_id and x.source_revision=p_scan.revision and x.source_sha256=p_scan.sha256;
 dtype:=coalesce(a.document_type,'unclassified');
 if dtype='performance-insurance' then
  return jsonb_build_object('id',p_scan.id,'revision',p_scan.revision,'documentType','unclassified','group',null,'plate',null,'dealerName',null,'status','not-applicable','targetOwnerId',null,'carId',null);
 end if;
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
 -- Canonical insurance metadata has no vehicle slot. Cached older draft proofs
 -- cannot fill one after the same immutable scan has been classified as insurance.
 if p_action in('prepare','finish') then
  perform 1 from snote_scanner_private.scans s join snote_scanner_private.analyses a on a.scan_id=s.id and a.company_id=s.company_id and a.source_revision=s.revision and a.source_sha256=s.sha256
   where s.request_id=did and s.company_id=p_company and s.stage='active' and s.deleted_at is null for share of s,a;
  perform 1 from snote_scanner_private.scans s join snote_scanner_private.analyses a on a.scan_id=s.id and a.company_id=s.company_id and a.source_revision=s.revision and a.source_sha256=s.sha256
   where s.request_id=did and s.company_id=p_company and s.stage='active' and s.deleted_at is null and a.document_type='performance-insurance' for share of s,a;
  if found then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 end if;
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

revoke all on function snote_scanner_private.analysis_wire_value(snote_scanner_private.analyses,text) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
