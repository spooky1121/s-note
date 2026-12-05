-- Persist server-attested page-two plates without exposing them to older clients.
-- Images, upload identities, vehicle links, actor checks and grants stay unchanged.
begin;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_scope_v2280;
alter table snote_scanner_private.analyses drop constraint if exists scanner_analysis_document_scope_v2302;
alter table snote_scanner_private.analyses add constraint scanner_analysis_document_scope_v2302
 check(document_type in('registration','performance-1','performance-2') or (plate is null and not plate_needs_review and plate_status='not-applicable' and filename is null));

create or replace function snote_scanner_private.document_filename(p_scan snote_scanner_private.scans,p_type text,p_plate text)
returns text language sql stable strict set search_path='' as $$
 select case when p_type in('registration','performance-1','performance-2') then
  (case p_type when 'registration' then '자동차등록증' when 'performance-1' then '성능기록부 1장' else '성능기록부 2장' end)||p_plate||'(스캔'||to_char(p_scan.created_at at time zone 'Asia/Seoul','YYYY-MM-DD')||')'||
  case p_scan.mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' end end;
$$;

create or replace function snote_scanner_private.analysis_response(p_row snote_scanner_private.analyses,p_modern boolean)
returns jsonb language sql stable strict set search_path='' as $$
 select snote_scanner_private.analysis_value(p_row)||case
  when p_row.document_type='performance-2' then jsonb_build_object('plate',null,'plateNeedsReview',false,'plateStatus','not-applicable','filename',null)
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
 extended boolean;preserve boolean:=false;modern boolean:=false;page2_modern boolean:=false;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'SCANNER_FORBIDDEN' using errcode='42501';end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>8192 then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 if p_payload?'format' then
  if jsonb_typeof(p_payload->'format') is distinct from 'string' or p_payload->>'format' not in('v2280','v2302') then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
  modern:=true;page2_modern:=p_payload->>'format'='v2302';p_payload:=p_payload-'format';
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
   if found then answer:=answer||jsonb_build_object(s.id::text,case when page2_modern then snote_scanner_private.analysis_value(a) else snote_scanner_private.analysis_response(a,modern) end);end if;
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
  return jsonb_build_object('ok',true,'companyId',p_company,'analysis',case when found then case when page2_modern then snote_scanner_private.analysis_value(a) else snote_scanner_private.analysis_response(a,modern) end else null end,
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
  if dtype not in('registration','performance-1','performance-2') and (plate_value is not null or plate_review or plate_state<>'not-applicable')
   or dtype='performance-2' and not page2_modern and (plate_value is not null or plate_review or plate_state<>'not-applicable')
   or dtype in('registration','performance-1','performance-2') and not(
    (not modern and dtype='performance-1' or not page2_modern and dtype='performance-2') and plate_state='not-applicable' and plate_value is null and not plate_review
   ) and (plate_state='not-applicable' or plate_state='ready' and (plate_value is null or plate_review) or plate_state<>'ready' and (plate_value is not null or not plate_review)) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 else
  plate_value:=null;plate_review:=dtype='registration' or (modern and dtype='performance-1') or (page2_modern and dtype='performance-2');plate_state:=case when dtype='registration' or (modern and dtype='performance-1') then 'pending' when page2_modern and dtype='performance-2' then 'review' else 'not-applicable' end;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('snote-scanner-analysis:'||s.id::text,0));
 select * into a from snote_scanner_private.analyses x where x.scan_id=s.id for update;
 preserve:=found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1','performance-2') and (dtype<>'performance-2' or not page2_modern or a.plate_status<>'not-applicable') and (not extended or plate_state='pending' or ((not modern and dtype='performance-1' or not page2_modern and dtype='performance-2') and plate_state='not-applicable'));
 if preserve then plate_value:=a.plate;plate_review:=a.plate_needs_review;plate_state:=a.plate_status;end if;
 -- A different confirmed result for exactly the same source is a conflict to
 -- review, never an arbitrary last-writer choice or a silently renamed file.
 if found and a.company_id=p_company and a.source_revision=s.revision and a.source_sha256=s.sha256 and a.document_type=dtype and dtype in('registration','performance-1','performance-2') and a.plate_status='ready' and plate_state='ready' and a.plate is distinct from plate_value then
  plate_value:=null;plate_review:=true;plate_state:='review';
 end if;
 file_value:=case when dtype in('registration','performance-1','performance-2') and plate_state='ready' then snote_scanner_private.document_filename(s,dtype,plate_value) end;
 if v?'filename' and v->'filename'<>'null'::jsonb and (jsonb_typeof(v->'filename') is distinct from 'string' or (v->>'filename' is distinct from file_value and not(not modern and dtype='registration' and plate_state='ready' and v->>'filename'='스캔-'||to_char(s.created_at at time zone 'Asia/Seoul','YYYYMMDD')||'자동차등록증'||plate_value||'.jpg'))) then raise exception 'SCANNER_INVALID' using errcode='22023';end if;
 insert into snote_scanner_private.analyses(scan_id,company_id,source_revision,source_sha256,document_type,rotation,orientation,needs_review,plate,plate_needs_review,plate_status,filename)
 values(s.id,p_company,s.revision,s.sha256,dtype,turn,direction,review,plate_value,plate_review,plate_state,file_value)
 on conflict(scan_id) do update set company_id=excluded.company_id,source_revision=excluded.source_revision,source_sha256=excluded.source_sha256,document_type=excluded.document_type,
 rotation=excluded.rotation,orientation=excluded.orientation,needs_review=excluded.needs_review,plate=excluded.plate,plate_needs_review=excluded.plate_needs_review,plate_status=excluded.plate_status,filename=excluded.filename,updated_at=clock_timestamp()
 returning * into a;
 return jsonb_build_object('ok',true,'companyId',p_company,'analysis',case when page2_modern then snote_scanner_private.analysis_value(a) else snote_scanner_private.analysis_response(a,modern) end,
  'source',jsonb_build_object('width',s.width,'height',s.height,'mimeType',s.mime_type,'createdAt',to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
end$$;

commit;
