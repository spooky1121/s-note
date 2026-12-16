-- Keep all existing signed requests and slot-bound ciphertext intact.
alter table snote_intake_private.id_images
  drop constraint id_images_slot_check,
  drop constraint id_images_notice_version_check,
  add constraint id_images_slot_check check (slot in ('owner','joint','business')),
  add constraint id_images_notice_version_check check (
    (slot in ('owner','joint') and notice_version='id-photo-v1') or
    (slot='business' and notice_version='sales-docs-v2')
  );

create or replace function public.snote_intake_submit_v5(
  p_token_hash text, p_session_hash text, p_customer jsonb, p_consent_version text,
  p_identity_cipher text, p_signature jsonb, p_receipt_details jsonb, p_documents jsonb, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  target public.snote_customer_intake%rowtype;
  result jsonb;
  k text;
begin
  if pg_catalog.jsonb_typeof(p_documents) is distinct from 'object' or p_documents = '{}'::jsonb
    or p_request_id is null then
    return snote_intake_private.failure('VALIDATION_ERROR','첨부 정보를 확인해 주세요.');
  end if;
  if p_documents ? 'business' and
     (p_receipt_details->>'business' is distinct from 'invoice'
       or p_receipt_details->'privacyConsent' is distinct from 'true'::jsonb
       or p_receipt_details->'cashConfirmed' is distinct from 'false'::jsonb) then
    return snote_intake_private.failure('VALIDATION_ERROR','세금계산서 선택 및 서류 제공 동의를 확인해 주세요.');
  end if;
  for k in select pg_catalog.jsonb_object_keys(p_documents) loop
    if k not in ('owner','joint','business') or pg_catalog.jsonb_typeof(p_documents->k) <> 'string'
      or pg_catalog.length(p_documents->>k) not between 208 and 737336 then
      return snote_intake_private.failure('VALIDATION_ERROR','첨부 형식을 확인해 주세요.');
    end if;
  end loop;
  -- Same lock order as the wizard. No attachment can be added to a previously signed intake.
  result := public.snote_intake_submit_context_v5(p_token_hash,p_session_hash);
  if result->>'ok' is distinct from 'true' then return result; end if;
  if (result->>'id')::uuid is distinct from p_request_id then
    return snote_intake_private.failure('VALIDATION_ERROR','접수 정보가 일치하지 않습니다.');
  end if;
  result := public.snote_intake_submit_v4(p_token_hash,p_session_hash,p_customer,p_consent_version,
    p_identity_cipher,p_signature,p_receipt_details);
  if result->>'ok' is distinct from 'true' or result->>'alreadySubmitted' = 'true' then return result; end if;
  select * into strict target from public.snote_customer_intake
    where id=p_request_id and token_hash=p_token_hash and submitted_at is not null for update;
  insert into snote_intake_private.id_images(intake_id,slot,ciphertext,accepted_at,notice_version)
    select target.id, key, pg_catalog.decode(value,'base64'), target.submitted_at,
      case when key='business' then 'sales-docs-v2' else 'id-photo-v1' end
    from pg_catalog.jsonb_each_text(p_documents);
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
  -- Reuse authenticated owner, active company, car, revocation and 30-day checks.
  access_row := public.snote_intake_details_v3(p_id);
  if p_slot is null or p_slot not in ('list','owner','joint','business')
    or access_row->>'ok' is distinct from 'true' or (access_row->>'ownerId')::uuid is distinct from auth.uid()
    or auth.uid() is null or (access_row->>'id')::uuid is distinct from p_id then
    return snote_intake_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');
  end if;
  if p_slot='list' then
    select coalesce(pg_catalog.jsonb_agg(slot order by case slot when 'owner' then 1 when 'joint' then 2 else 3 end),'[]'::jsonb) into meta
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

-- CREATE OR REPLACE preserves the original role grants.
notify pgrst, 'reload schema';
