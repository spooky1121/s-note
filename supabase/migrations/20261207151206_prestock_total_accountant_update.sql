-- Allow an active company admin/accountant to edit only the shared prestock
-- bank total. Generic finance_limits permissions and lender/account settings
-- are intentionally unchanged; all returned state comes from the locked row.
begin;

create schema if not exists snote_prestock_private;
revoke all on schema snote_prestock_private from public,anon,authenticated,service_role;

create or replace function snote_prestock_private.update_total(
 p_company uuid,p_expected bigint,p_total numeric
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor record;
 row public.zc_datasets;
 item record;
 next_payload jsonb;
 meta_index integer;
 meta jsonb;
 prestock jsonb;
 nil constant uuid:='00000000-0000-0000-0000-000000000000';
begin
 -- Reuse the confirmed, non-anonymous, non-banned session guard and the
 -- single active membership guard (which locks membership FOR SHARE).
 perform snote_private.share_actor();
 select * into actor from snote_taxonomy_private.member(false);
 if p_company is distinct from actor.company_id then
  raise exception 'PRESTOCK_TOTAL_FORBIDDEN' using errcode='42501';
 end if;
 perform 1 from public.zc_members m
 where m.user_id=actor.actor_id and m.company_id=actor.company_id
  and m.active is true and m.role in('admin','accountant') for share;
 if not found then raise exception 'PRESTOCK_TOTAL_FORBIDDEN' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_expected>2147483647 then
  raise exception 'PRESTOCK_TOTAL_INVALID_REVISION' using errcode='22023';
 end if;
 if p_total is null or p_total<0 or p_total>9999999999999
  or p_total<>pg_catalog.trunc(p_total) then
  raise exception 'PRESTOCK_TOTAL_INVALID_AMOUNT' using errcode='22023';
 end if;

 select d.* into row from public.zc_datasets d
 where d.company_id=p_company and d.dataset='finance_limits' and d.owner_id=nil
 for update;
 if not found then
  if p_expected<>0 then raise exception 'PRESTOCK_TOTAL_CONFLICT' using errcode='40001';end if;
  -- No lender defaults or bank details are invented when the dataset has not
  -- been initialized. ON CONFLICT serializes simultaneous first saves too.
  next_payload:=pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
   '_snote203_meta',pg_catalog.jsonb_build_object('prestock',pg_catalog.jsonb_build_object('total',p_total))));
  insert into public.zc_datasets(company_id,dataset,owner_id,payload,revision,updated_by)
  values(p_company,'finance_limits',nil,next_payload,1,actor.actor_id)
  on conflict do nothing returning * into row;
  if not found then raise exception 'PRESTOCK_TOTAL_CONFLICT' using errcode='40001';end if;
 else
  -- Stale requests always conflict, even if their requested amount now matches.
  if row.revision is distinct from p_expected then
   raise exception 'PRESTOCK_TOTAL_CONFLICT' using errcode='40001';
  end if;
  if row.revision<1 or pg_catalog.jsonb_typeof(row.payload) is distinct from 'array'
   or pg_catalog.octet_length(row.payload::text)>3000000 then
   raise exception 'PRESTOCK_TOTAL_INVALID_PAYLOAD' using errcode='22023';
  end if;
  -- Preserve array order, every lender tuple and unknown object/metadata key.
  -- Reject ambiguous/malformed metadata instead of normalizing other settings.
  for item in select value,ordinality from pg_catalog.jsonb_array_elements(row.payload) with ordinality loop
   if pg_catalog.jsonb_typeof(item.value) not in('array','object') then
    raise exception 'PRESTOCK_TOTAL_INVALID_PAYLOAD' using errcode='22023';
   end if;
   if pg_catalog.jsonb_typeof(item.value)='object' and item.value?'_snote203_meta' then
    if meta_index is not null or pg_catalog.jsonb_typeof(item.value->'_snote203_meta') is distinct from 'object' then
     raise exception 'PRESTOCK_TOTAL_INVALID_PAYLOAD' using errcode='22023';
    end if;
    meta_index:=(item.ordinality-1)::integer;
    meta:=item.value->'_snote203_meta';
   end if;
  end loop;
  if meta is null then
   next_payload:=row.payload||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    '_snote203_meta',pg_catalog.jsonb_build_object('prestock',pg_catalog.jsonb_build_object('total',p_total))));
  else
   if meta?'prestock' and pg_catalog.jsonb_typeof(meta->'prestock') is distinct from 'object' then
    raise exception 'PRESTOCK_TOTAL_INVALID_PAYLOAD' using errcode='22023';
   end if;
   prestock:=coalesce(meta->'prestock','{}'::jsonb);
   meta:=pg_catalog.jsonb_set(meta,'{prestock}',prestock||pg_catalog.jsonb_build_object('total',p_total),true);
   next_payload:=pg_catalog.jsonb_set(row.payload,array[meta_index::text,'_snote203_meta'],meta,false);
  end if;
  if pg_catalog.octet_length(next_payload::text)>3000000 then
   raise exception 'PRESTOCK_TOTAL_INVALID_PAYLOAD' using errcode='22023';
  end if;
  -- A same-value request with the current revision is a read-only canonical
  -- acknowledgement. It creates neither a fake audit write nor a revision.
  if next_payload=row.payload then
   return pg_catalog.jsonb_build_object('ok',true,'companyId',p_company,'revision',row.revision,'payload',row.payload);
  end if;
  if row.revision=2147483647 then
   raise exception 'PRESTOCK_TOTAL_REVISION_LIMIT' using errcode='22023';
  end if;
  update public.zc_datasets d
  set payload=next_payload,revision=d.revision+1,updated_by=actor.actor_id,updated_at=pg_catalog.clock_timestamp()
  where d.company_id=p_company and d.dataset='finance_limits' and d.owner_id=nil
  returning d.* into row;
 end if;
 insert into public.zc_audit(company_id,actor_id,entity,item_key,action)
 values(p_company,actor.actor_id,'dataset','finance_limits:'||nil::text,'prestock_total_update');
 return pg_catalog.jsonb_build_object('ok',true,'companyId',p_company,'revision',row.revision,'payload',row.payload);
end$$;

create or replace function public.snote_prestock_total_update(
 p_company uuid,p_expected bigint,p_total numeric
)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_prestock_private.update_total(p_company,p_expected,p_total);
$$;

revoke all on function snote_prestock_private.update_total(uuid,bigint,numeric) from public,anon,authenticated,service_role;
revoke all on function public.snote_prestock_total_update(uuid,bigint,numeric) from public,anon,authenticated,service_role;
grant usage on schema snote_prestock_private to authenticated;
grant execute on function snote_prestock_private.update_total(uuid,bigint,numeric) to authenticated;
grant execute on function public.snote_prestock_total_update(uuid,bigint,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
