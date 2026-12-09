begin;

-- Restore only the previous RPC bodies. All stored dealer snapshots, customer
-- ciphertext, signatures, hashes, requests and records remain untouched.
do $purchase_dealer_phone_guard$
declare actual_md5 text;
begin
 select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid='snote_purchase_private.snote_purchase_create_v2(uuid,text,jsonb)'::regprocedure;
 if actual_md5 is null or actual_md5 not in('5a469e830ef19a32c64c3c758a4ca46d','d50245c28725a851dd19f51c1260aa09') then
  raise exception 'PURCHASE_DOCUMENT_FUNCTION_CHANGED' using errcode='55000';
 end if;
 select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid='snote_purchase_private.snote_purchase_read_v2(uuid)'::regprocedure;
 if actual_md5 is null or actual_md5 not in('9f204c997a1bc5666c1def3859866685','68d7b0a1b7460f35a5ef4cbd627bb9b5') then
  raise exception 'PURCHASE_DOCUMENT_FUNCTION_CHANGED' using errcode='55000';
 end if;
end;
$purchase_dealer_phone_guard$;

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

notify pgrst,'reload schema';
commit;
