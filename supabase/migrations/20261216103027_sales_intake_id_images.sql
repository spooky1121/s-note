-- Each image is a separately encrypted JPEG, never part of the public list or vehicle media.
create table snote_intake_private.id_images (
  intake_id uuid not null references public.snote_customer_intake(id) on delete cascade,
  slot text not null check (slot in ('owner', 'joint')),
  ciphertext bytea not null check (octet_length(ciphertext) between 156 and 553000),
  accepted_at timestamptz not null,
  notice_version text not null check (notice_version = 'id-photo-v1'),
  primary key (intake_id, slot)
);
alter table snote_intake_private.id_images enable row level security;
revoke all on table snote_intake_private.id_images from public, anon, authenticated, service_role;

-- The request id is only returned to the server, after checking the phone session.
create function public.snote_intake_submit_context_v5(p_token_hash text, p_session_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  ctx jsonb;
  rid uuid;
begin
  ctx := public.snote_intake_submit_context_v3(p_token_hash,p_session_hash);
  if ctx->>'ok' is distinct from 'true' then return ctx; end if;
  select id into strict rid from public.snote_customer_intake where token_hash=p_token_hash;
  return ctx || pg_catalog.jsonb_build_object('id',rid);
end;
$fn$;

create function public.snote_intake_submit_v5(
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
  for k in select pg_catalog.jsonb_object_keys(p_documents) loop
    if k not in ('owner','joint') or pg_catalog.jsonb_typeof(p_documents->k) <> 'string'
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
    select target.id, key, pg_catalog.decode(value,'base64'), target.submitted_at, 'id-photo-v1'
    from pg_catalog.jsonb_each_text(p_documents);
  return result;
end;
$fn$;

create function public.snote_intake_read_id_image(p_id uuid,p_slot text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  access_row jsonb;
  meta jsonb;
  doc snote_intake_private.id_images%rowtype;
begin
  -- Reuse authenticated owner, active company, car, revocation and 30-day checks.
  access_row := public.snote_intake_details_v3(p_id);
  if p_slot is null or p_slot not in ('list','owner','joint')
    or access_row->>'ok' is distinct from 'true' or (access_row->>'ownerId')::uuid is distinct from auth.uid()
    or auth.uid() is null or (access_row->>'id')::uuid is distinct from p_id then
    return snote_intake_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');
  end if;
  if p_slot='list' then
    select coalesce(pg_catalog.jsonb_agg(slot order by slot desc),'[]'::jsonb) into meta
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

revoke all on function public.snote_intake_submit_context_v5(text,text) from public,anon,authenticated,service_role;
revoke all on function public.snote_intake_submit_v5(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function public.snote_intake_read_id_image(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.snote_intake_submit_context_v5(text,text) to service_role;
grant execute on function public.snote_intake_submit_v5(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid) to service_role;
grant execute on function public.snote_intake_read_id_image(uuid,text) to authenticated;
