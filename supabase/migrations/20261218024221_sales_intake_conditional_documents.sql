-- v2.384: preserve legacy signed requests and all existing slot-bound ciphertext.
begin;

alter table snote_intake_private.id_images
  drop constraint id_images_slot_check,
  drop constraint id_images_notice_version_check,
  add constraint id_images_slot_check check (slot in ('owner','joint','business','family')),
  add constraint id_images_notice_version_check check (
    (slot in ('owner','joint') and notice_version='id-photo-v1') or
    (slot='business' and notice_version='sales-docs-v2') or
    (slot='family' and notice_version='sales-docs-v3')
  );

create or replace function public.snote_intake_submit_v6(
  p_token_hash text, p_session_hash text, p_customer jsonb, p_consent_version text,
  p_identity_cipher text, p_signature jsonb, p_receipt_details jsonb, p_documents jsonb,
  p_request_id uuid, p_joint_ownership boolean
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  target public.snote_customer_intake%rowtype;
  result jsonb;
  k text;
  changed integer;
begin
  -- Empty documents still record the customer's explicit ownership selection.
  if pg_catalog.jsonb_typeof(p_documents) is distinct from 'object'
    or p_request_id is null or p_joint_ownership is null then
    return snote_intake_private.failure('VALIDATION_ERROR','첨부 및 공동명의 선택을 확인해 주세요.');
  end if;
  if p_documents <> '{}'::jsonb and p_receipt_details->'privacyConsent' is distinct from 'true'::jsonb then
    return snote_intake_private.failure('VALIDATION_ERROR','서류 제공 동의를 확인해 주세요.');
  end if;
  if p_documents ? 'joint' and not p_joint_ownership then
    return snote_intake_private.failure('VALIDATION_ERROR','공동명의 선택을 확인해 주세요.');
  end if;
  if p_documents ? 'family' and coalesce(p_receipt_details->>'children','') not in ('two','three') then
    return snote_intake_private.failure('VALIDATION_ERROR','다자녀 선택 및 첨부 서류를 확인해 주세요.');
  end if;
  if p_documents ? 'business' and
     (p_receipt_details->>'business' is distinct from 'invoice'
       or p_receipt_details->'cashConfirmed' is distinct from 'false'::jsonb) then
    return snote_intake_private.failure('VALIDATION_ERROR','세금계산서 선택을 확인해 주세요.');
  end if;
  for k in select pg_catalog.jsonb_object_keys(p_documents) loop
    if k not in ('owner','joint','business','family') or pg_catalog.jsonb_typeof(p_documents->k) <> 'string'
      or pg_catalog.length(p_documents->>k) not between 208 and 737336 then
      return snote_intake_private.failure('VALIDATION_ERROR','첨부 형식을 확인해 주세요.');
    end if;
  end loop;
  -- Keep the existing car/link/session lock order and bind every ciphertext to
  -- the request used by the server's AES-GCM authenticated context.
  result := public.snote_intake_submit_context_v5(p_token_hash,p_session_hash);
  if result->>'ok' is distinct from 'true' then return result; end if;
  if (result->>'id')::uuid is distinct from p_request_id then
    return snote_intake_private.failure('VALIDATION_ERROR','접수 정보가 일치하지 않습니다.');
  end if;
  select * into strict target from public.snote_customer_intake
    where id=p_request_id and token_hash=p_token_hash for update;
  if target.submitted_at is not null and
    target.submission_payload->'jointOwnership' is distinct from pg_catalog.to_jsonb(p_joint_ownership) then
    -- A retry cannot amend a signed choice or add a choice to a legacy intake.
    return snote_intake_private.failure('ALREADY_SUBMITTED','이미 완료된 접수입니다. 공동명의 선택을 새로 저장하지 않았습니다.');
  end if;
  result := public.snote_intake_submit_v4(p_token_hash,p_session_hash,p_customer,p_consent_version,
    p_identity_cipher,p_signature,p_receipt_details);
  if result->>'ok' is distinct from 'true' or result->>'alreadySubmitted' = 'true' then return result; end if;
  select * into strict target from public.snote_customer_intake
    where id=p_request_id and token_hash=p_token_hash and submitted_at is not null for update;
  update public.snote_customer_intake
    set submission_payload = submission_payload || pg_catalog.jsonb_build_object('jointOwnership',p_joint_ownership)
    where id=target.id;
  if not found then raise exception '공동명의 선택을 저장하지 못했습니다.' using errcode='P0001'; end if;
  if result->>'canonicalApplied' = 'true' then
    update public.zc_customers as customer
      set payload = customer.payload || pg_catalog.jsonb_build_object('jointOwnership',p_joint_ownership)
      where customer.company_id=target.company_id and customer.owner_id=target.owner_id and customer.car_id=target.car_id
        and customer.payload->'intakeSource'->>'requestId'=target.id::text
        and customer.payload->'customerSignature'=target.submission_payload->'signature';
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception '고객 공동명의 선택을 저장하지 못했습니다.' using errcode='P0001'; end if;
  end if;
  insert into snote_intake_private.id_images(intake_id,slot,ciphertext,accepted_at,notice_version)
    select target.id, key, pg_catalog.decode(value,'base64'), target.submitted_at,
      case key when 'family' then 'sales-docs-v3' when 'business' then 'sales-docs-v2' else 'id-photo-v1' end
    from pg_catalog.jsonb_each_text(p_documents);
  -- Any metadata/ciphertext write failure rolls back the existing v4 submission,
  -- identity, signature and canonical customer insert in the same transaction.
  return result;
end;
$fn$;

create or replace function public.snote_intake_read_id_image(p_id uuid,p_slot text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  access_row jsonb;
  meta jsonb;
  doc snote_intake_private.id_images%rowtype;
begin
  -- Preserve authenticated owner, active company/car, revocation and 30-day checks.
  access_row := public.snote_intake_details_v3(p_id);
  if p_slot is null or p_slot not in ('list','owner','joint','business','family')
    or access_row->>'ok' is distinct from 'true' or (access_row->>'ownerId')::uuid is distinct from auth.uid()
    or auth.uid() is null or (access_row->>'id')::uuid is distinct from p_id then
    return snote_intake_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');
  end if;
  if p_slot='list' then
    select coalesce(pg_catalog.jsonb_agg(slot order by case slot when 'owner' then 1 when 'joint' then 2 when 'business' then 3 else 4 end),'[]'::jsonb) into meta
    from snote_intake_private.id_images where intake_id=p_id and accepted_at>pg_catalog.clock_timestamp()-interval '30 days';
    return pg_catalog.jsonb_build_object('ok',true,'slots',meta);
  end if;
  select * into doc from snote_intake_private.id_images where intake_id=p_id and slot=p_slot
    and accepted_at>pg_catalog.clock_timestamp()-interval '30 days';
  if not found then return snote_intake_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.'); end if;
  return pg_catalog.jsonb_build_object('ok',true,'id',p_id,'slot',doc.slot,
    'companyId',access_row->>'companyId','ownerId',access_row->>'ownerId','carId',access_row->>'carId',
    'ciphertext',pg_catalog.replace(pg_catalog.encode(doc.ciphertext,'base64'),E'\n',''));
end;
$fn$;

revoke all on function public.snote_intake_submit_v6(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.snote_intake_submit_v6(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid,boolean) to service_role;
-- CREATE OR REPLACE preserves the read function's authenticated-only grant.
notify pgrst, 'reload schema';
commit;
