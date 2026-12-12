-- Purchase customer details remain an authenticated encrypted document.
-- Additive upgrade: no existing vehicle, sale customer, signature or evidence
-- is deleted. Plain customer identity/address/bank fields never reach SQL.
begin;
alter table snote_purchase_private.requests
 add column if not exists flow_version text not null default 'purchase-v1',
 add column if not exists document_context jsonb;
alter table snote_purchase_private.records
 add column if not exists customer_cipher text,
 add column if not exists customer_hash text,
 add column if not exists document_context jsonb;
alter table snote_purchase_private.requests drop constraint if exists purchase_request_flow_version;
alter table snote_purchase_private.requests add constraint purchase_request_flow_version check(flow_version in('purchase-v1','purchase-v2'));
alter table snote_purchase_private.requests drop constraint if exists purchase_request_document_context;
alter table snote_purchase_private.requests add constraint purchase_request_document_context check(document_context is null or(jsonb_typeof(document_context)='object' and octet_length(document_context::text)<=8192));
alter table snote_purchase_private.records drop constraint if exists records_consent_version_check;
alter table snote_purchase_private.records drop constraint if exists purchase_record_consent_version;
alter table snote_purchase_private.records add constraint purchase_record_consent_version check(consent_version in('purchase-v1','purchase-v2'));
alter table snote_purchase_private.records drop constraint if exists purchase_record_encrypted_customer;
alter table snote_purchase_private.records add constraint purchase_record_encrypted_customer check(
 (consent_version='purchase-v1' and customer_cipher is null and customer_hash is null)
 or(consent_version='purchase-v2' and customer_cipher is not null and customer_hash is not null
  and customer_cipher~'^spc2[.][a-f0-9]{24}[.][a-f0-9]{32,}$' and length(customer_cipher)<=16384
  and mod(length(split_part(customer_cipher,'.',3)),2)=0 and customer_hash~'^[a-f0-9]{64}$'
  and document_context is not null and jsonb_typeof(document_context)='object' and octet_length(document_context::text)<=8192));

-- Include only known legal-company/vehicle document fields. The caller is an
-- already verified staff endpoint, not a browser-provided owner/company ID.
create or replace function snote_purchase_private.document_context(p_company uuid,p_owner uuid,p_plate text)
returns jsonb language plpgsql stable set search_path='' as $$
declare company jsonb;vehicle jsonb:=jsonb_build_object('plate',p_plate);raw jsonb;k text;v jsonb;count integer;
begin
 select jsonb_strip_nulls(jsonb_build_object(
  'name',nullif(left(btrim(to_jsonb(c)->>'name'),200),''),
  'business_number',nullif(left(btrim(to_jsonb(c)->>'business_number'),20),''),
  'representative_name',nullif(left(btrim(to_jsonb(c)->>'representative_name'),100),''),
  'business_phone',nullif(left(btrim(coalesce(to_jsonb(c)->>'business_phone',to_jsonb(c)->>'phone')),30),''),
  'business_address',nullif(left(btrim(to_jsonb(c)->>'business_address'),200),''),
  'business_address_detail',nullif(left(btrim(to_jsonb(c)->>'business_address_detail'),200),''))) into company
 from public.zc_companies c where c.id=p_company;
 select count(*) into count from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)x
 where d.company_id=p_company and d.owner_id=p_owner and d.dataset='cars' and jsonb_typeof(x)='object'
 and upper(regexp_replace(normalize(x->>'plate',NFKC),'[[:space:]-]','','g'))=p_plate;
 if count=1 then
  select x into raw from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)x
  where d.company_id=p_company and d.owner_id=p_owner and d.dataset='cars' and jsonb_typeof(x)='object'
  and upper(regexp_replace(normalize(x->>'plate',NFKC),'[[:space:]-]','','g'))=p_plate;
  foreach k in array array['model','make','year','km','vin','color','vehicleType'] loop
   v:=raw->k;
   if jsonb_typeof(v) in('string','number') and length(v#>>'{}') between 1 and 200
    and snote_purchase_private.valid_text(v#>>'{}',200) then vehicle:=vehicle||jsonb_build_object(k,v);end if;
  end loop;
 end if;
 return jsonb_build_object('company',coalesce(company,'{}'::jsonb),'vehicle',vehicle);
end;$$;
create or replace function snote_purchase_private.summary(p_request snote_purchase_private.requests,p_record snote_purchase_private.records,p_full boolean default false)
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;state text;
begin
 state:=case when p_record.id is not null then 'completed' when p_request.revoked_at is not null then 'revoked'
  when p_request.expires_at<=clock_timestamp() then 'expired' else 'pending' end;
 result:=jsonb_build_object('id',coalesce(p_record.id,p_request.id),'requestId',p_request.id,'customerName',p_request.snapshot->>'customerName',
  'plate',p_request.snapshot->>'plate','amountWon',p_request.snapshot->'amountWon','phone',p_request.phone,
  'companyName',p_request.company_name,'ownerName',p_request.owner_name,'status',state,'createdAt',p_request.created_at,
  'expiresAt',p_request.expires_at,'deliveryStatus',p_request.delivery_status,'revokedAt',p_request.revoked_at,
  'submittedAt',p_record.submitted_at,'consentVersion',p_record.consent_version,'flowVersion',p_request.flow_version);
 if p_full and p_record.id is not null then
  result:=result||jsonb_build_object('signature',p_record.signature,'proof',jsonb_build_object('version',1,'purpose','purchase_confirmation',
   'consentVersion',p_record.consent_version,'verifiedAt',p_record.verified_at,'signedAt',p_record.submitted_at,
   'snapshotHash',p_record.snapshot_hash,'submissionId',p_record.submission_id));
 end if;
 if p_full then
  result:=result||jsonb_build_object('documentContext',coalesce(p_record.document_context,p_request.document_context));
  if p_record.consent_version='purchase-v2' then
   -- Used by the authorized server decryptor only; API never forwards these.
   result:=result||jsonb_build_object('customerCipher',p_record.customer_cipher,'customerHash',p_record.customer_hash,'tokenHash',p_request.token_hash);
   result:=jsonb_set(result,'{proof}',result->'proof'||jsonb_build_object('customerHash',p_record.customer_hash));
  end if;
 end if;return result;
end;$$;

create or replace function snote_purchase_private.snote_purchase_info(p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r,false);if e is not null then return e;end if;
 return jsonb_build_object('ok',true,'status',case when r.submitted_at is not null then 'completed' else 'pending' end,
  'companyName',r.company_name,'ownerName',r.owner_name,'phoneMasked',left(r.phone,3)||'-****-'||right(r.phone,4),'expiresAt',r.expires_at,'submittedAt',r.submitted_at,'flowVersion',r.flow_version);
end;$$;

create or replace function snote_purchase_private.snote_purchase_verify(p_token_hash text,p_challenge_id uuid,p_otp_hash text,p_session_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;at timestamptz:=clock_timestamp();expiry timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_challenge_id is null or p_otp_hash is null or p_otp_hash!~'^[a-f0-9]{64}$' or p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('VALIDATION_ERROR','인증 입력을 확인해 주세요.');end if;
 if r.challenge_id is distinct from p_challenge_id then return snote_purchase_private.failure('INVALID_CODE','현재 인증번호를 다시 확인해 주세요.');end if;
 if r.otp_attempts>=5 then return snote_purchase_private.failure('LOCKED','인증번호 확인 횟수를 초과했습니다. 새 인증번호를 요청해 주세요.');end if;
 if r.otp_delivery_status<>'sent' or r.otp_hash is null then return snote_purchase_private.failure('INVALID_CODE','현재 인증번호를 다시 확인해 주세요.');end if;
 at:=clock_timestamp();if r.otp_expires_at is null or r.otp_expires_at<=at then
  update snote_purchase_private.requests set otp_hash=null,otp_expires_at=null where id=r.id;
  return snote_purchase_private.failure('INVALID_CODE','인증번호 사용 기한이 지났습니다.');
 end if;
 if r.otp_hash<>p_otp_hash then
  update snote_purchase_private.requests set otp_attempts=otp_attempts+1,otp_hash=case when otp_attempts+1>=5 then null else otp_hash end where id=r.id;
  return snote_purchase_private.failure(case when r.otp_attempts+1>=5 then 'LOCKED' else 'INVALID_CODE' end,'인증번호가 일치하지 않습니다.');
 end if;
 expiry:=least(at+interval '30 minutes',r.expires_at);
 update snote_purchase_private.requests set otp_hash=null,otp_expires_at=null,session_hash=p_session_hash,session_expires_at=expiry,verified_at=at where id=r.id;
 return jsonb_build_object('ok',true,'id',r.id,'snapshot',r.snapshot,'companyName',r.company_name,'ownerName',r.owner_name,'expiresAt',r.expires_at,'sessionExpiresAt',expiry,'flowVersion',r.flow_version);
end;$$;

create or replace function snote_purchase_private.snote_purchase_context(p_token_hash text,p_session_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' or r.session_hash is null or r.session_hash<>p_session_hash or r.session_expires_at is null or r.session_expires_at<=clock_timestamp() or r.verified_at is null then
  return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 return jsonb_build_object('ok',true,'id',r.id,'snapshot',r.snapshot,'companyName',r.company_name,'ownerName',r.owner_name,'expiresAt',r.expires_at,'sessionExpiresAt',r.session_expires_at,'flowVersion',r.flow_version);
end;$$;

create or replace function snote_purchase_private.snote_purchase_submit(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;c snote_purchase_private.records;e jsonb;signature jsonb;at timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r,false);if e is not null then return e;end if;
 if r.flow_version<>'purchase-v1' then return snote_purchase_private.failure('VALIDATION_ERROR','새 매입 고객 정보 입력을 완료해 주세요.');end if;
 if p_submission_id is null or p_consent_version is distinct from 'purchase-v1' then return snote_purchase_private.failure('VALIDATION_ERROR','매입 확인 동의를 확인해 주세요.');end if;
 signature:=snote_intake_private.wizard_signature(p_signature);
 if signature is null then return snote_purchase_private.failure('VALIDATION_ERROR','확인 내용을 읽고 서명해 주세요.');end if;
 if p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if r.submitted_at is not null then
  select * into c from snote_purchase_private.records where source_request_id=r.id;
  if found and c.submission_id=p_submission_id and c.signature=signature and c.session_hash=p_session_hash then
   return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',c.submitted_at,'alreadySubmitted',true);
  end if;
  return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 확인을 마친 자료입니다. 기존 서명은 변경하지 않았습니다.');
 end if;
 if r.session_hash is null or r.session_hash<>p_session_hash or r.session_expires_at is null or r.session_expires_at<=clock_timestamp() or r.verified_at is null then
  return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if exists(select 1 from snote_purchase_private.records where company_id=r.company_id and owner_id=r.owner_id and submission_id=p_submission_id) then return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 사용한 제출 요청입니다. 기존 자료는 변경하지 않았습니다.');end if;
 at:=clock_timestamp();
 insert into snote_purchase_private.records(source_request_id,company_id,owner_id,snapshot,snapshot_hash,company_name,owner_name,submission_id,session_hash,consent_version,signature,verified_at,submitted_at)
 values(r.id,r.company_id,r.owner_id,r.snapshot,r.snapshot_hash,r.company_name,r.owner_name,p_submission_id,p_session_hash,'purchase-v1',signature,r.verified_at,at) returning * into c;
 update snote_purchase_private.requests set submitted_at=at,otp_hash=null,otp_expires_at=null where id=r.id;
 -- A failure rolls back both the signed record and completion. No sale customer
 -- record, vehicle status, contract or accounting row is read or written here.
 return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',at,'alreadySubmitted',false);
end;$$;
create or replace function snote_purchase_private.snote_purchase_create_v2(p_request_id uuid,p_token_hash text,p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;r snote_purchase_private.requests;
begin
 -- The existing guarded creation owns company/user locks, validation, quota and
 -- idempotency. No client supplies either the legal company or vehicle context.
 result:=snote_purchase_private.snote_purchase_create(p_request_id,p_token_hash,p_snapshot);
 if coalesce((result->>'ok')::boolean,false) is not true then return result;end if;
 select * into r from snote_purchase_private.requests where id=(result->>'id')::uuid for update;
 if (result->>'created')::boolean then
  update snote_purchase_private.requests set flow_version='purchase-v2',document_context=snote_purchase_private.document_context(r.company_id,r.owner_id,r.snapshot->>'plate')
  where id=r.id returning * into r;
 elsif r.flow_version<>'purchase-v2' then
  return snote_purchase_private.failure('REQUEST_REUSED','이미 다른 방식으로 사용한 요청입니다. 새 요청으로 진행해 주세요.');
 end if;
 return result||jsonb_build_object('flowVersion',r.flow_version);
end;$$;
create or replace function snote_purchase_private.snote_purchase_read_v2(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.zc_members:=snote_purchase_private.staff();r snote_purchase_private.requests;c snote_purchase_private.records;
begin
 select q.* into r from snote_purchase_private.requests q
 where q.company_id=m.company_id and q.owner_id=m.user_id and(q.id=p_id or exists(select 1 from snote_purchase_private.records s where s.id=p_id and s.source_request_id=q.id and s.company_id=m.company_id and s.owner_id=m.user_id));
 if not found then return snote_purchase_private.failure('FORBIDDEN','매입 고객 확인 요청을 조회할 수 없습니다.');end if;
 select * into c from snote_purchase_private.records where source_request_id=r.id and company_id=m.company_id and owner_id=m.user_id;
 return jsonb_build_object('ok',true,'record',snote_purchase_private.summary(r,c,true));
end;$$;
create or replace function snote_purchase_private.snote_purchase_submit_v2(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text,p_customer_cipher text,p_customer_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;c snote_purchase_private.records;e jsonb;signature jsonb;at timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r,false);if e is not null then return e;end if;
 if r.flow_version<>'purchase-v2' or p_submission_id is null or p_consent_version is distinct from 'purchase-v2'
 or p_customer_cipher is null or p_customer_cipher!~'^spc2[.][a-f0-9]{24}[.][a-f0-9]{32,}$' or length(p_customer_cipher)>16384
 or mod(length(split_part(p_customer_cipher,'.',3)),2)<>0 or p_customer_hash is null or p_customer_hash!~'^[a-f0-9]{64}$' then
  return snote_purchase_private.failure('VALIDATION_ERROR','매입 고객 정보와 개인정보 수집 동의를 확인해 주세요.');end if;
 signature:=snote_intake_private.wizard_signature(p_signature);
 if signature is null then return snote_purchase_private.failure('VALIDATION_ERROR','확인 내용을 읽고 서명해 주세요.');end if;
 if p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if r.submitted_at is not null then
  select * into c from snote_purchase_private.records where source_request_id=r.id;
  if found and c.consent_version='purchase-v2' and c.submission_id=p_submission_id and c.signature=signature and c.session_hash=p_session_hash and c.customer_hash=p_customer_hash then
   -- Encryption uses a fresh nonce per HTTP attempt. The keyed digest binds the
   -- exact normalized clear payload; an exact retry keeps the original cipher.
   return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',c.submitted_at,'alreadySubmitted',true);
  end if;
  return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 입력을 마친 자료입니다. 기존 정보와 서명은 변경하지 않았습니다.');
 end if;
 if r.session_hash is null or r.session_hash<>p_session_hash or r.session_expires_at is null or r.session_expires_at<=clock_timestamp() or r.verified_at is null then
  return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if r.document_context is null or jsonb_typeof(r.document_context)<>'object' then return snote_purchase_private.failure('VALIDATION_ERROR','매입 요청의 상사 정보를 확인해 주세요.');end if;
 if exists(select 1 from snote_purchase_private.records where company_id=r.company_id and owner_id=r.owner_id and submission_id=p_submission_id) then return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 사용한 제출 요청입니다. 기존 자료는 변경하지 않았습니다.');end if;
 at:=clock_timestamp();
 insert into snote_purchase_private.records(source_request_id,company_id,owner_id,snapshot,snapshot_hash,company_name,owner_name,submission_id,session_hash,consent_version,signature,verified_at,submitted_at,customer_cipher,customer_hash,document_context)
 values(r.id,r.company_id,r.owner_id,r.snapshot,r.snapshot_hash,r.company_name,r.owner_name,p_submission_id,p_session_hash,'purchase-v2',signature,r.verified_at,at,p_customer_cipher,p_customer_hash,r.document_context) returning * into c;
 update snote_purchase_private.requests set submitted_at=at,otp_hash=null,otp_expires_at=null where id=r.id;
 return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',at,'alreadySubmitted',false);
end;$$;

-- Public Data API wrappers retain invoker privileges. Matching private RPCs
-- check the live actor/session before reading or writing encrypted evidence.
create or replace function public.snote_purchase_create_v2(p_request_id uuid,p_token_hash text,p_snapshot jsonb)
returns jsonb language sql security invoker set search_path='' as $$select snote_purchase_private.snote_purchase_create_v2(p_request_id,p_token_hash,p_snapshot);$$;
create or replace function public.snote_purchase_read_v2(p_id uuid)
returns jsonb language sql security invoker set search_path='' as $$select snote_purchase_private.snote_purchase_read_v2(p_id);$$;
create or replace function public.snote_purchase_submit_v2(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text,p_customer_cipher text,p_customer_hash text)
returns jsonb language sql security invoker set search_path='' as $$select snote_purchase_private.snote_purchase_submit_v2(p_token_hash,p_session_hash,p_submission_id,p_signature,p_consent_version,p_customer_cipher,p_customer_hash);$$;
revoke all on function snote_purchase_private.document_context(uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.snote_purchase_create_v2(uuid,text,jsonb),public.snote_purchase_read_v2(uuid),public.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text),
 snote_purchase_private.snote_purchase_create_v2(uuid,text,jsonb),snote_purchase_private.snote_purchase_read_v2(uuid),snote_purchase_private.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.snote_purchase_create_v2(uuid,text,jsonb),public.snote_purchase_read_v2(uuid),snote_purchase_private.snote_purchase_create_v2(uuid,text,jsonb),snote_purchase_private.snote_purchase_read_v2(uuid) to authenticated;
grant execute on function public.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text),snote_purchase_private.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
