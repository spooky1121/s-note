-- Explicitly confirmed saved scans may fill an empty same-company vehicle slot.
-- Source images/upload ACKs, the native scanner protocol and ordinary ACLs remain intact.
begin;
-- Keep old performance-1 metadata readable while new analyses obtain a plate.
alter table snote_scanner_private.analyses drop constraint if exists analyses_check;
alter table snote_scanner_private.analyses drop constraint if exists analyses_check1;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_scope_v2280;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_plate_scope_v2280;
alter table snote_scanner_private.analyses add constraint scanner_analysis_document_scope_v2280
 check(document_type in('registration','performance-1') or (plate is null and not plate_needs_review and plate_status='not-applicable' and filename is null));
alter table snote_scanner_private.analyses add constraint scanner_analysis_plate_scope_v2280
 check(document_type<>'registration' or plate_status<>'not-applicable');

create or replace function snote_scanner_private.document_filename(p_scan snote_scanner_private.scans,p_type text,p_plate text)
returns text language sql stable strict set search_path='' as $$
 select case when p_type in('registration','performance-1') then
  (case p_type when 'registration' then '자동차등록증' else '성능기록부 1장' end)||p_plate||'(스캔'||to_char(p_scan.created_at at time zone 'Asia/Seoul','YYYY-MM-DD')||')'||
  case p_scan.mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' end end;
$$;

-- The rollout bridge keeps old deployed workers readable while new workers
-- explicitly request canonical v2280 metadata. Storage and ACKs are unchanged.
create or replace function snote_scanner_private.analysis_response(p_row snote_scanner_private.analyses,p_modern boolean)
returns jsonb language sql stable strict set search_path='' as $$
 select snote_scanner_private.analysis_value(p_row)||case
  when p_modern then '{}'::jsonb
  when p_row.document_type='performance-1' then jsonb_build_object('plate',null,'plateNeedsReview',false,'plateStatus','not-applicable','filename',null)
  when p_row.document_type='registration' and p_row.plate_status='ready' then jsonb_build_object('filename',
   '스캔-'||to_char((select s.created_at from snote_scanner_private.scans s where s.id=p_row.scan_id and s.company_id=p_row.company_id) at time zone 'Asia/Seoul','YYYYMMDD')||'자동차등록증'||p_row.plate||'.jpg')
  else '{}'::jsonb end;
$$;

create or replace function snote_scanner_private.analysis_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s snote_scanner_private.scans;a snote_scanner_private.analyses;sid uuid;ids uuid[];raw jsonb;v jsonb;answer jsonb:='{}'::jsonb;
 dtype text;turn integer;direction text;review boolean;plate_value text;plate_review boolean;plate_state text;file_value text;canonical_label text;
 extended boolean;preserve boolean:=false;modern boolean:=false;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 if p_payload?'format' then
  if jsonb_typeof(p_payload->'format') is distinct from 'string' or p_payload->>'format'<>'v2280' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  modern:=true;p_payload:=p_payload-'format';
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
   if found then answer:=answer||jsonb_build_object(s.id::text,snote_scanner_private.analysis_response(a,modern));end if;
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'analyses',answer);
 end if;
 if p_action not in('get','save') or not(p_payload?&array['id','revision','sha256']) or (select count(*) from jsonb_object_keys(p_payload))<>(case when p_action='save' then 4 else 3 end)
  or jsonb_typeof(p_payload->'id') is distinct from 'string' or coalesce(p_payload->>'id','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  or jsonb_typeof(p_payload->'revision') is distinct from 'number' or coalesce(p_payload->>'revision','')!~'^[1-9][0-9]{0,8}$'
  or jsonb_typeof(p_payload->'sha256') is distinct from 'string' or coalesce(p_payload->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 sid:=(p_payload->>'id')::uuid;
 if sid='00000000-0000-0000-0000-000000000000'::uuid then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 select * into s from snote_scanner_private.scans x where x.id=sid and x.company_id=p_company and x.stage='active' and x.deleted_at is null for share;
 if not found or s.revision::text is distinct from p_payload->>'revision' or s.sha256 is distinct from p_payload->>'sha256' then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if p_action='get' then
  select * into a from snote_scanner_private.analyses x where x.scan_id=s.id and x.company_id=p_company and x.source_revision=s.revision and x.source_sha256=s.sha256;
  return jsonb_build_object('ok',true,'companyId',p_company,'analysis',case when found then snote_scanner_private.analysis_response(a,modern) else null end,
   'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
 end if;
 v:=p_payload->'analysis';
 if v is null or jsonb_typeof(v)<>'object' or not(v?&array['documentType','rotation','orientation','needsReview'])
  or exists(select 1 from jsonb_object_keys(v) k where k not in('documentType','label','rotation','orientation','needsReview','plate','plateNeedsReview','plateStatus','filename'))
  or coalesce(v->>'documentType','') not in('registration','performance-1','performance-2','unclassified')
  or jsonb_typeof(v->'rotation') is distinct from 'number' or coalesce(v->>'rotation','') not in('0','90','180','270')
  or coalesce(v->>'orientation','') not in('portrait','landscape','square','unknown') or jsonb_typeof(v->'needsReview') is distinct from 'boolean' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 dtype:=v->>'documentType';turn:=(v->>'rotation')::integer;direction:=v->>'orientation';review:=(v->>'needsReview')::boolean;
 canonical_label:=case dtype when 'registration' then '자동차 등록증' when 'performance-1' then '자동차 성능지 1장' when 'performance-2' then '자동차 성능지 2장' else '미분류' end;
 if v?'label' and (jsonb_typeof(v->'label') is distinct from 'string' or v->>'label' is distinct from canonical_label) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 extended:=v?'plate' or v?'plateNeedsReview' or v?'plateStatus';
 if extended then
  if not(v?&array['plate','plateNeedsReview','plateStatus']) or jsonb_typeof(v->'plateNeedsReview') is distinct from 'boolean'
   or jsonb_typeof(v->'plateStatus') is distinct from 'string' or coalesce(v->>'plateStatus','') not in('pending','ready','review','error','not-applicable')
   or (v->'plate'<>'null'::jsonb and (jsonb_typeof(v->'plate') is distinct from 'string' or (v->>'plate')!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$')) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  plate_value:=v->>'plate';plate_review:=(v->>'plateNeedsReview')::boolean;plate_state:=v->>'plateStatus';
  if dtype not in('registration','performance-1') and (plate_value is not null or plate_review or plate_state<>'not-applicable')
   or dtype in('registration','performance-1') and not(not modern and dtype='performance-1' and plate_state='not-applicable' and plate_value is null and not plate_review) and (plate_state='not-applicable' or plate_state='ready' and (plate_value is null or plate_review) or plate_state<>'ready' and (plate_value is not null or not plate_review)) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 else
  plate_value:=null;plate_review:=dtype='registration' or (modern and dtype='performance-1');plate_state:=case when dtype='registration' or (modern and dtype='performance-1') then 'pending' else 'not-applicable' end;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('snote-scanner-analysis:'||s.id::text,0));
 select * into a from snote_scanner_private.analyses x where x.scan_id=s.id for update;
 preserve:=found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1') and (not extended or plate_state='pending' or (not modern and dtype='performance-1' and plate_state='not-applicable'));
 if preserve then plate_value:=a.plate;plate_review:=a.plate_needs_review;plate_state:=a.plate_status;end if;
 -- A different confirmed result for exactly the same source is a conflict to
 -- review, never an arbitrary last-writer choice or a silently renamed file.
 if found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1') and a.plate_status='ready' and plate_state='ready' and a.plate is distinct from plate_value then
  plate_value:=null;plate_review:=true;plate_state:='review';
 end if;
 file_value:=case when dtype in('registration','performance-1') and plate_state='ready' then snote_scanner_private.document_filename(s,dtype,plate_value) end;
 if v?'filename' and v->'filename'<>'null'::jsonb and (jsonb_typeof(v->'filename') is distinct from 'string' or (v->>'filename' is distinct from file_value and not(not modern and dtype='registration' and plate_state='ready' and v->>'filename'='스캔-'||to_char(s.created_at at time zone 'Asia/Seoul','YYYYMMDD')||'자동차등록증'||plate_value||'.jpg'))) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 insert into snote_scanner_private.analyses(scan_id,company_id,source_revision,source_sha256,document_type,rotation,orientation,needs_review,plate,plate_needs_review,plate_status,filename)
 values(s.id,p_company,s.revision,s.sha256,dtype,turn,direction,review,plate_value,plate_review,plate_state,file_value)
 on conflict(scan_id) do update set company_id=excluded.company_id,source_revision=excluded.source_revision,source_sha256=excluded.source_sha256,document_type=excluded.document_type,
 rotation=excluded.rotation,orientation=excluded.orientation,needs_review=excluded.needs_review,plate=excluded.plate,plate_needs_review=excluded.plate_needs_review,plate_status=excluded.plate_status,filename=excluded.filename,updated_at=clock_timestamp()
 returning * into a;
 return jsonb_build_object('ok',true,'companyId',p_company,'analysis',snote_scanner_private.analysis_response(a,modern),
  'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
end$$;

create table if not exists snote_scanner_private.transfer_requests(
 id uuid primary key,
 company_id uuid not null references public.zc_companies(id),
 actor_id uuid not null references auth.users(id),session_id uuid not null,
 scan_id uuid not null references snote_scanner_private.scans(id),
 source_revision integer not null check(source_revision>=1),
 source_sha256 text not null check(source_sha256~'^[a-f0-9]{64}$'),
 analysis jsonb not null check(jsonb_typeof(analysis)='object'),
 fingerprint jsonb not null check(jsonb_typeof(fingerprint)='object'),
 target_owner_id uuid not null,car_id text not null check(char_length(car_id) between 1 and 200 and car_id!~'[[:cntrl:]]'),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists scanner_transfer_scan on snote_scanner_private.transfer_requests(company_id,scan_id);
alter table snote_scanner_private.transfer_requests enable row level security;
revoke all on snote_scanner_private.transfer_requests from public,anon,authenticated,service_role;
drop policy if exists scanner_transfer_requests_direct_deny on snote_scanner_private.transfer_requests;
create policy scanner_transfer_requests_direct_deny on snote_scanner_private.transfer_requests for all to anon,authenticated,service_role using(false) with check(false);

-- A list projection returns only display/selection identity, never storage paths,
-- image contents, source hashes, proof material or other vehicle/customer fields.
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
   ) into linked;
   state:=case when linked then 'linked' when exists(select 1 from public.zc_media m where m.company_id=p_scan.company_id and m.car_id=car_value and m.group_name=slot) then 'existing' else 'ready' end;
  end if;
 end if;
 return jsonb_build_object('id',p_scan.id,'revision',p_scan.revision,'documentType',dtype,'group',slot,'plate',plate_value,'dealerName',dealer,'status',state,'targetOwnerId',owner_value,'carId',car_value);
end$$;

create or replace function snote_scanner_private.transfer_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s snote_scanner_private.scans;a snote_scanner_private.analyses;t snote_scanner_private.transfer_requests;raw jsonb;ids uuid[]:='{}'::uuid[];answer jsonb:='[]'::jsonb;
 sid uuid;rid uuid;expected integer;owner_value uuid;car_value text;candidate jsonb;source jsonb;result jsonb;analysis_value jsonb;existing boolean;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>16384 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 if p_action='list' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or jsonb_typeof(p_payload->'items') is distinct from 'array' or jsonb_array_length(p_payload->'items')>30 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  for raw in select value from jsonb_array_elements(p_payload->'items') loop
   if jsonb_typeof(raw)<>'object' or (select count(*) from jsonb_object_keys(raw))<>2 or not(raw?&array['id','revision'])
    or jsonb_typeof(raw->'id') is distinct from 'string' or coalesce(raw->>'id','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or jsonb_typeof(raw->'revision') is distinct from 'number' or coalesce(raw->>'revision','')!~'^[1-9][0-9]{0,9}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
   sid:=(raw->>'id')::uuid;
   begin expected:=(raw->>'revision')::integer;exception when others then raise exception 'SCANNER_INVALID' using errcode='22023';end;
   if sid='00000000-0000-0000-0000-000000000000'::uuid or sid=any(ids) or expected<1 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
   ids:=array_append(ids,sid);
   select * into s from snote_scanner_private.scans x where x.id=sid and x.company_id=p_company and x.revision=expected and x.stage='active' and x.deleted_at is null for share;
   if not found then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
   answer:=answer||jsonb_build_array(snote_scanner_private.transfer_item(s));
  end loop;
  return jsonb_build_object('ok',true,'companyId',p_company,'items',answer);
 end if;
 if p_action is null or p_action not in('prepare','finish','status') or jsonb_typeof(p_payload->'requestId') is distinct from 'string'
  or coalesce(p_payload->>'requestId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 rid:=(p_payload->>'requestId')::uuid;
 if rid='00000000-0000-0000-0000-000000000000'::uuid then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 -- Serialize with ordinary vehicle uploads, deletes, restores and link finalization.
 perform snote_private.recycle_lock(p_company);
 select * into t from snote_scanner_private.transfer_requests x where x.id=rid for update;
 existing:=found;
 if existing and (t.company_id<>p_company or t.actor_id<>p_actor or t.session_id<>p_session) then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 if p_action='prepare' then
  if (select count(*) from jsonb_object_keys(p_payload))<>7 or not(p_payload?&array['requestId','id','revision','targetOwnerId','carId','documentType','plate'])
   or jsonb_typeof(p_payload->'id') is distinct from 'string' or coalesce(p_payload->>'id','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or jsonb_typeof(p_payload->'targetOwnerId') is distinct from 'string' or coalesce(p_payload->>'targetOwnerId','')!~*'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or jsonb_typeof(p_payload->'revision') is distinct from 'number' or coalesce(p_payload->>'revision','')!~'^[1-9][0-9]{0,9}$'
   or jsonb_typeof(p_payload->'carId') is distinct from 'string' or char_length(coalesce(p_payload->>'carId','')) not between 1 and 200 or (p_payload->>'carId')~'[[:cntrl:]]'
   or jsonb_typeof(p_payload->'documentType') is distinct from 'string' or coalesce(p_payload->>'documentType','') not in('registration','performance-1')
   or jsonb_typeof(p_payload->'plate') is distinct from 'string' or coalesce(p_payload->>'plate','')!~'^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[0-9]{1,3}|[0-9]{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호][0-9]{4}$' then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  sid:=(p_payload->>'id')::uuid;owner_value:=(p_payload->>'targetOwnerId')::uuid;car_value:=p_payload->>'carId';
  begin expected:=(p_payload->>'revision')::integer;exception when others then raise exception 'SCANNER_INVALID' using errcode='22023';end;
  if sid='00000000-0000-0000-0000-000000000000'::uuid or owner_value='00000000-0000-0000-0000-000000000000'::uuid or expected<1 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  if existing and t.fingerprint is distinct from p_payload then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 else
  if (select count(*) from jsonb_object_keys(p_payload))<>1 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  if not existing then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
  sid:=t.scan_id;expected:=t.source_revision;owner_value:=t.target_owner_id;car_value:=t.car_id;
 end if;
 select * into s from snote_scanner_private.scans x where x.id=sid and x.company_id=p_company and x.revision=expected and x.stage='active' and x.deleted_at is null for share;
 if not found then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 select * into a from snote_scanner_private.analyses x where x.scan_id=s.id and x.company_id=p_company and x.source_revision=s.revision and x.source_sha256=s.sha256 for share;
 if not found or a.document_type not in('registration','performance-1') or a.needs_review or a.orientation='unknown' or a.plate_status<>'ready' or a.plate_needs_review or a.plate is null then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 analysis_value:=snote_scanner_private.analysis_value(a);
 if existing and (t.source_sha256<>s.sha256 or t.analysis is distinct from analysis_value) then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if p_action='prepare' and ((p_payload->>'documentType') is distinct from a.document_type or (p_payload->>'plate') is distinct from a.plate) then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 candidate:=snote_scanner_private.transfer_item(s);
 if candidate->>'targetOwnerId' is distinct from owner_value::text or candidate->>'carId' is distinct from car_value then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 if p_action='prepare' then
  if not existing then
   if (select count(*) from snote_scanner_private.transfer_requests x join snote_scanner_private.vehicle_links l on l.draft_id=x.id where x.company_id=p_company and l.status='prepared' and l.expires_at>clock_timestamp())>=20 then raise exception 'SCANNER_BUSY' using errcode='54000';end if;
   insert into snote_scanner_private.transfer_requests(id,company_id,actor_id,session_id,scan_id,source_revision,source_sha256,analysis,fingerprint,target_owner_id,car_id)
    values(rid,p_company,p_actor,p_session,s.id,s.revision,s.sha256,analysis_value,p_payload,owner_value,car_value) returning * into t;
  end if;
  source:=jsonb_build_object('draftId',rid,'sha256',s.sha256,'mimeType',s.mime_type,'size',s.file_size,'width',s.width,'height',s.height,'documentType',a.document_type,'plate',a.plate,'filename',snote_scanner_private.document_filename(s,a.document_type,a.plate));
  result:=snote_scanner_private.link_action(p_actor,p_session,p_company,'prepare',source);
 else
  result:=snote_scanner_private.link_action(p_actor,p_session,p_company,p_action,jsonb_build_object('draftId',rid,'sha256',s.sha256));
 end if;
 if result->>'status' not in('prepared','linked','skipped') then raise exception 'SCANNER_CONFLICT' using errcode='40001';end if;
 return jsonb_build_object('ok',true,'companyId',p_company,'requestId',rid,'item',snote_scanner_private.transfer_item(s),'duplicate',result->'duplicate','status',result->'status','plan',result->'plan',
  'source',jsonb_build_object('id',s.id,'revision',s.revision,'sha256',s.sha256,'mimeType',s.mime_type,'size',s.file_size,'width',s.width,'height',s.height));
end$$;

create or replace function public.snote_scanner_transfer_v1(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$select snote_scanner_private.transfer_action(p_actor,p_session,p_company,p_action,p_payload);$$;
revoke all on function snote_scanner_private.analysis_response(snote_scanner_private.analyses,boolean),snote_scanner_private.document_filename(snote_scanner_private.scans,text,text),snote_scanner_private.transfer_item(snote_scanner_private.scans),snote_scanner_private.transfer_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_transfer_v1(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_scanner_private.transfer_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_transfer_v1(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
