-- Edit/all document workspaces, including live same-company native own/admin access.
-- No source inventory/customer writes; private context IDs remain recipient scoped.
begin;

do $guard$
begin
 if (select md5(prosrc) from pg_catalog.pg_proc where oid='snote_private.shared_contract_lookup(uuid,uuid,text,boolean)'::regprocedure) not in('0afd8bcf17ac256a0824d55fadc841de','b434e50d732f08debc316d305123ea34') then raise exception 'SHARED_DOCUMENT_BASELINE_CHANGED' using errcode='55000';end if;
 if (select md5(prosrc) from pg_catalog.pg_proc where oid='snote_private.shared_contract_bind(uuid,uuid,text,jsonb)'::regprocedure) not in('ce80298a99e35925f60ad7c834879442','b66754529a89d3cc54cb90c5dad78895') then raise exception 'SHARED_DOCUMENT_BASELINE_CHANGED' using errcode='55000';end if;
 if (select md5(prosrc) from pg_catalog.pg_proc where oid='snote_private.shared_contract_lock(uuid,uuid,text,boolean)'::regprocedure) not in('d593aef412c719b80aa4ba4c489d4b08','659859e319cb3e8cd059c5239fda540f') then raise exception 'SHARED_DOCUMENT_BASELINE_CHANGED' using errcode='55000';end if;
end;
$guard$;

alter table snote_private.shared_contract_contexts add column if not exists access_kind text not null default 'invitation';
alter table snote_private.shared_contract_contexts alter column invitation_id drop not null,alter column invitation_version drop not null;
do $constraint$
begin
 if not exists(select 1 from pg_constraint where conrelid='snote_private.shared_contract_contexts'::regclass and conname='shared_contract_authority_shape') then
  alter table snote_private.shared_contract_contexts add constraint shared_contract_authority_shape check(
   (access_kind='invitation' and invitation_id is not null and invitation_version is not null and invitation_version>0)
   or (access_kind='native' and invitation_id is null and invitation_version is null));
 end if;
end;
$constraint$;
create unique index if not exists shared_contract_native_identity on snote_private.shared_contract_contexts(recipient_company_id,recipient_id,source_company_id,source_owner_id,source_car_id) where access_kind='native';
-- Existing invitation rows, customer rows, source cars and public RPCs remain intact.
alter table snote_private.shared_contract_contexts enable row level security;
revoke all on snote_private.shared_contract_contexts from public,anon,authenticated,service_role;

create or replace function snote_private.shared_document_permission(p_permission text)
returns boolean language sql immutable security invoker set search_path='' as $f$
 select coalesce(p_permission in('edit','all'),false);
$f$;
revoke all on function snote_private.shared_document_permission(text) from public,anon,authenticated,service_role;

create or replace function snote_private.shared_contract_native_allowed(p_recipient uuid,p_recipient_company uuid,p_source_owner uuid,p_source_company uuid)
returns boolean language sql stable security definer set search_path='' as $f$
 -- Stored-recipient authority, not auth.uid(), also supports existing intake/RLS callers.
 select coalesce(p_recipient_company=p_source_company
  and snote_private.share_member(p_recipient,p_recipient_company)
  and snote_private.share_member(p_source_owner,p_source_company)
  and (select count(*) from public.zc_members where user_id=p_recipient and active and role in('dealer','admin'))=1
  and exists(select 1 from public.zc_members where user_id=p_recipient and company_id=p_source_company and active
   and role in('dealer','admin') and (p_recipient=p_source_owner or role='admin')),false);
$f$;
revoke all on function snote_private.shared_contract_native_allowed(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create or replace function snote_private.shared_contract_lookup(p_company uuid,p_owner uuid,p_car text,p_allow_sold boolean default true)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c snote_private.shared_contract_contexts;s snote_private.vehicle_shares;d public.zc_datasets;
 raw jsonb;safe jsonb;company public.zc_companies;legal jsonb;payments jsonb;
begin
 if p_car is null or p_car !~ '^sc:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null;end if;
 select * into c from snote_private.shared_contract_contexts where id=substring(p_car from 4)::uuid
  and recipient_company_id=p_company and recipient_id=p_owner;
 if not found or not snote_private.share_member(p_owner,p_company)
  or (select count(*) from public.zc_members where user_id=p_owner and active and role in('dealer','admin'))<>1
  or not snote_private.share_member(c.source_owner_id,c.source_company_id) then return null;end if;
 if c.access_kind='native' then
  if not snote_private.shared_contract_native_allowed(p_owner,p_company,c.source_owner_id,c.source_company_id) then return null;end if;
 else
 select * into s from snote_private.vehicle_shares where invitation_id=c.invitation_id and version=c.invitation_version
  and company_id=c.source_company_id and owner_id=c.source_owner_id and car_id=c.source_car_id
  and recipient_id=p_owner and recipient_company_id=p_company and state='accepted' and snote_private.shared_document_permission(permission);
 if not found then return null;end if;
 end if;
 select * into d from public.zc_datasets where company_id=c.source_company_id and owner_id=c.source_owner_id and dataset='cars';
 if not found or jsonb_typeof(d.payload) is distinct from 'array'
  or snote_private.share_vehicle_owner(c.source_company_id,c.source_car_id) is distinct from c.source_owner_id
  or (select count(*) from jsonb_array_elements(d.payload)x where jsonb_typeof(x)='object' and x->>'id'=c.source_car_id)<>1 then return null;end if;
 select x into raw from jsonb_array_elements(d.payload)x where x->>'id'=c.source_car_id;
 if jsonb_typeof(raw->'model') is distinct from 'string' or length(btrim(raw->>'model')) not between 1 and 200
  or (not p_allow_sold and coalesce(raw->>'status','') not in('판매중','계약중','매입진행','수리중')) then return null;end if;
 select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into safe from jsonb_each(raw)
 where key=any(array['model','make','group','generation','grade','subgrade','extra','plate','vin','year','km','mileage','color','buy','sell','purchaseAt','status','inventoryLoan','inventoryLender','fuel','transmission','category','moneyUnit'])
  and jsonb_typeof(value) in('string','number') and length(value#>>'{}')<=200;
 safe:=safe||jsonb_build_object('id',p_car,'model',btrim(raw->>'model'));
 select * into company from public.zc_companies where id=c.source_company_id;
 if not found then return null;end if;
 select coalesce(jsonb_object_agg(key,to_jsonb(left(value#>>'{}',case when key in('business_address','business_address_detail') then 500 else 200 end))),'{}'::jsonb)
  into legal from jsonb_each(to_jsonb(company))
  where key=any(array['business_number','representative_name','business_postcode','business_address','business_address_detail','business_phone','corporate_number']) and jsonb_typeof(value)='string';
 legal:=legal||jsonb_build_object('id',company.id,'name',left(company.name,200));
 -- Only the vehicle owner's two explicitly registered receiving accounts are
 -- shared. No member profile, other company account, customer or document path.
 select snote_private.payment_accounts_normalize(a.accounts) into payments
  from snote_private.member_payment_accounts a
  where a.company_id=c.source_company_id and a.user_id=c.source_owner_id;
 if not found then payments:=jsonb_build_object('vehicle',null,'transfer',null);end if;
 return jsonb_build_object('ok',true,'carId',p_car,'companyId',p_company,'ownerId',p_owner,
  'source',jsonb_build_object('companyId',c.source_company_id,'ownerId',c.source_owner_id,'carId',c.source_car_id),
  'nativeAccess',c.access_kind='native',
  'access',case when c.access_kind='native' then 'null'::jsonb else jsonb_build_object('invitationId',c.invitation_id,'version',c.invitation_version) end,
  'car',safe,'sourceCompany',legal,'sourcePaymentAccounts',payments);
end$f$;

create or replace function snote_private.shared_contract_lock(p_company uuid,p_owner uuid,p_car text,p_allow_sold boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c snote_private.shared_contract_contexts;result jsonb;
begin
 if p_car is null or p_car !~ '^sc:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null;end if;
 select * into c from snote_private.shared_contract_contexts where id=substring(p_car from 4)::uuid
  and recipient_company_id=p_company and recipient_id=p_owner;
 if not found then return null;end if;
 perform snote_private.shared_contract_company_locks(p_company,c.source_company_id);
 -- Match sharing's dataset-before-share row order and recheck after waiting.
 perform 1 from public.zc_datasets where company_id=c.source_company_id and owner_id=c.source_owner_id and dataset='cars' for share;
 if c.access_kind='native' then
  perform 1 from public.zc_members where company_id=c.source_company_id and user_id in(p_owner,c.source_owner_id) order by user_id for share;
 else
  perform 1 from snote_private.vehicle_shares where invitation_id=c.invitation_id for share;
 end if;
 perform 1 from snote_private.shared_contract_contexts where id=c.id for share;
 result:=snote_private.shared_contract_lookup(p_company,p_owner,p_car,p_allow_sold);
 return result;
end$f$;

create or replace function snote_private.shared_contract_bind(p_company uuid,p_owner uuid,p_car text,p_access jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=snote_private.share_actor();recipient uuid;s snote_private.vehicle_shares;
 context_id uuid;virtual_id text;result jsonb;native boolean:=p_access is null;
begin
 if p_company is null or p_owner is null or p_car is null or length(p_car) not between 1 and 200 then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 if not native then perform snote_private.vehicle_share_assert_access_shape(p_access);end if;
 select min(company_id::text)::uuid into recipient from public.zc_members where user_id=actor and active and role in('dealer','admin') having count(*)=1;
 if recipient is null or not snote_private.share_member(actor,recipient) or not snote_private.share_member(p_owner,p_company) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 perform snote_private.shared_contract_company_locks(recipient,p_company);
 perform 1 from public.zc_datasets where company_id=p_company and owner_id=p_owner and dataset='cars' for share;
 if native then
  perform 1 from public.zc_members where company_id=p_company and user_id in(actor,p_owner) order by user_id for share;
  if not snote_private.shared_contract_native_allowed(actor,recipient,p_owner,p_company) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 else
 select * into s from snote_private.vehicle_shares where invitation_id=(p_access->>'invitationId')::uuid
  and version=(p_access->>'version')::integer and company_id=p_company and owner_id=p_owner and car_id=p_car
  and recipient_id=actor and recipient_company_id=recipient and state='accepted' and snote_private.shared_document_permission(permission) for share;
 if not found then raise exception 'SHARE_ACCESS_CHANGED' using errcode='42501';end if;
 end if;
 select id into context_id from snote_private.shared_contract_contexts where recipient_company_id=recipient
  and recipient_id=actor and ((native and access_kind='native' and source_company_id=p_company and source_owner_id=p_owner and source_car_id=p_car)
   or (not native and access_kind='invitation' and invitation_id=s.invitation_id and invitation_version=s.version));
 if not found then
  context_id:=gen_random_uuid();virtual_id:='sc:'||context_id::text;
  if exists(select 1 from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)x where d.company_id=recipient and d.dataset='cars' and x->>'id'=virtual_id)
   or exists(select 1 from public.zc_customers where company_id=recipient and owner_id=actor and car_id=virtual_id) then raise exception 'CONTEXT_ID_COLLISION' using errcode='40001';end if;
  insert into snote_private.shared_contract_contexts(id,recipient_company_id,recipient_id,source_company_id,source_owner_id,source_car_id,invitation_id,invitation_version,access_kind)
   values(context_id,recipient,actor,p_company,p_owner,p_car,case when native then null else s.invitation_id end,case when native then null else s.version end,case when native then 'native' else 'invitation' end);
 end if;
 result:=snote_private.shared_contract_lock(recipient,actor,'sc:'||context_id::text,false);
 if result is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 return result;
end$f$;

revoke all on function snote_private.shared_contract_lookup(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
revoke all on function snote_private.shared_contract_lock(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
revoke all on function snote_private.shared_contract_bind(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function snote_private.shared_contract_bind(uuid,uuid,text,jsonb) to authenticated;

commit;
