-- Purchase customer photos: ID card (all owners), business registration
-- (sole proprietors) and vehicle registration. Each image is a separately
-- encrypted JPEG written in the same transaction as the signed record.
-- Additive only: existing records, functions and grants are unchanged.
begin;

create table if not exists snote_purchase_private.documents (
 record_id uuid not null references snote_purchase_private.records(id) on delete cascade,
 slot text not null check (slot in ('identity','business','vehicle')),
 ciphertext bytea not null check (octet_length(ciphertext) between 156 and 553000),
 -- Keyed digest of slot and plain JPEG (computed by the server): an exact retry matches, a changed photo does not.
 content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
 accepted_at timestamptz not null,
 notice_version text not null check (notice_version='purchase-docs-v1'),
 primary key (record_id, slot)
);
alter table snote_purchase_private.documents enable row level security;
revoke all on table snote_purchase_private.documents from public,anon,authenticated,service_role;

-- Same checks and writes as submit_v2, then the photos for a first completion. A retry must present
-- exactly the stored photos (same slots and digests); stored photos are never replaced.
create or replace function snote_purchase_private.snote_purchase_submit_v3(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text,p_customer_cipher text,p_customer_hash text,p_documents jsonb,p_document_hashes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;k text;stored jsonb;
begin
 perform snote_purchase_private.service();
 if jsonb_typeof(p_documents) is distinct from 'object' or not(p_documents ? 'identity') or not(p_documents ? 'vehicle') then
  return snote_purchase_private.failure('VALIDATION_ERROR','신분증과 자동차등록증 사진을 첨부해 주세요.');end if;
 for k in select jsonb_object_keys(p_documents) loop
  if k not in ('identity','business','vehicle') or jsonb_typeof(p_documents->k)<>'string' or length(p_documents->>k) not between 208 and 737336 then
   return snote_purchase_private.failure('VALIDATION_ERROR','첨부 사진 형식을 확인해 주세요.');end if;
  if jsonb_typeof(p_document_hashes->k) is distinct from 'string' or (p_document_hashes->>k)!~'^[a-f0-9]{64}$' then
   return snote_purchase_private.failure('VALIDATION_ERROR','첨부 사진 형식을 확인해 주세요.');end if;
 end loop;
 if jsonb_typeof(p_document_hashes) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_document_hashes))<>(select count(*) from jsonb_object_keys(p_documents)) then
  return snote_purchase_private.failure('VALIDATION_ERROR','첨부 사진 형식을 확인해 주세요.');end if;
 result:=snote_purchase_private.snote_purchase_submit_v2(p_token_hash,p_session_hash,p_submission_id,p_signature,p_consent_version,p_customer_cipher,p_customer_hash);
 if result->>'ok' is distinct from 'true' then return result;end if;
 if result->>'alreadySubmitted'='true' then
  select coalesce(jsonb_object_agg(slot,content_hash),'{}'::jsonb) into stored from snote_purchase_private.documents where record_id=(result->>'recordId')::uuid;
  if stored is distinct from p_document_hashes then
   return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 입력을 마친 자료입니다. 기존 정보와 사진은 변경하지 않았습니다.');end if;
  return result;
 end if;
 insert into snote_purchase_private.documents(record_id,slot,ciphertext,content_hash,accepted_at,notice_version)
 select (result->>'recordId')::uuid,d.key,decode(d.value,'base64'),p_document_hashes->>d.key,(result->>'submittedAt')::timestamptz,'purchase-docs-v1'
 from jsonb_each_text(p_documents) d;
 return result;
end;$$;

-- Owner-scoped read through the existing read_v2 authorization. 'list' returns slot names only.
create or replace function snote_purchase_private.snote_purchase_read_document(p_id uuid,p_slot text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare access jsonb;rid uuid;doc snote_purchase_private.documents;slots jsonb;
begin
 if p_slot is null or p_slot not in ('list','identity','business','vehicle') then
  return snote_purchase_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');end if;
 access:=snote_purchase_private.snote_purchase_read_v2(p_id);
 if access->>'ok' is distinct from 'true' or access->'record'->>'status' is distinct from 'completed' then
  return snote_purchase_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');end if;
 rid:=(access->'record'->>'id')::uuid;
 if p_slot='list' then
  select coalesce(jsonb_agg(slot order by slot),'[]'::jsonb) into slots from snote_purchase_private.documents where record_id=rid and accepted_at>clock_timestamp()-interval '30 days';
  return jsonb_build_object('ok',true,'id',rid,'slots',slots);
 end if;
 -- Like sales ID photos, a picture can be opened for 30 days after signing.
 select * into doc from snote_purchase_private.documents where record_id=rid and slot=p_slot and accepted_at>clock_timestamp()-interval '30 days';
 if not found then return snote_purchase_private.failure('FORBIDDEN','첨부를 확인할 수 없습니다.');end if;
 return jsonb_build_object('ok',true,'id',rid,'slot',doc.slot,'tokenHash',access->'record'->>'tokenHash',
  'ciphertext',replace(encode(doc.ciphertext,'base64'),E'\n',''));
end;$$;

create or replace function public.snote_purchase_submit_v3(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text,p_customer_cipher text,p_customer_hash text,p_documents jsonb,p_document_hashes jsonb)
returns jsonb language sql security invoker set search_path='' as $$select snote_purchase_private.snote_purchase_submit_v3(p_token_hash,p_session_hash,p_submission_id,p_signature,p_consent_version,p_customer_cipher,p_customer_hash,p_documents,p_document_hashes);$$;
create or replace function public.snote_purchase_read_document(p_id uuid,p_slot text)
returns jsonb language sql security invoker set search_path='' as $$select snote_purchase_private.snote_purchase_read_document(p_id,p_slot);$$;

revoke all on function public.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb),public.snote_purchase_read_document(uuid,text),
 snote_purchase_private.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb),snote_purchase_private.snote_purchase_read_document(uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.snote_purchase_read_document(uuid,text),snote_purchase_private.snote_purchase_read_document(uuid,text) to authenticated;
grant execute on function public.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb),snote_purchase_private.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
