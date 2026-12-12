-- Exact-month dealer unit fees are separate from saved workbook JSON and
-- vehicle/finance data. Empty months never inherit another month's settings.
begin;
create schema if not exists snote_monthly_private;
revoke all on schema snote_monthly_private from public,anon,authenticated,service_role;

create or replace function snote_monthly_private.validate_rates(p_rates jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare item record;field record;amount numeric;
begin
 if p_rates is null or jsonb_typeof(p_rates) is distinct from 'object' or octet_length(p_rates::text)>400000 then
  raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(p_rates))>2000 then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
 for item in select key,value from jsonb_each(p_rates) loop
  if item.key!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or jsonb_typeof(item.value) is distinct from 'object' then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
  if (select count(*) from jsonb_object_keys(item.value))<>3 or not(item.value?'buyRate' and item.value?'sellRate' and item.value?'yardRate') then
   raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
  for field in select key,value from jsonb_each(item.value) loop
   if jsonb_typeof(field.value)='null' then continue;end if;
   if jsonb_typeof(field.value) is distinct from 'number' then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
   amount:=(field.value#>>'{}')::numeric;
   if amount<0 or amount>999999999999 or amount<>trunc(amount) then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
  end loop;
 end loop;
 return p_rates;
end$$;

create table if not exists snote_monthly_private.dealer_unit_rates(
 company_id uuid not null references public.zc_companies(id) on delete cascade,
 month text not null check(month~'^[0-9]{4}-(0[1-9]|1[0-2])$' and left(month,4)<>'0000'),
 rates jsonb not null default '{}'::jsonb check(snote_monthly_private.validate_rates(rates)=rates),
 version integer not null default 0 check(version between 0 and 2147483647),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(company_id,month)
);
alter table snote_monthly_private.dealer_unit_rates enable row level security;
revoke all on table snote_monthly_private.dealer_unit_rates from public,anon,authenticated,service_role;

create or replace function snote_monthly_private.actor(p_expected_company_id uuid,p_expected_user_id uuid,p_month text)
returns uuid language plpgsql set search_path='' as $$
declare actor_id uuid:=snote_private.share_actor();membership record;member_count integer:=0;company_id uuid;member_role text;
begin
 -- Authorize against current protected membership, never caller/JWT metadata.
 for membership in select m.company_id,m.role from public.zc_members m where m.user_id=actor_id and m.active is true for share loop
  member_count:=member_count+1;company_id:=membership.company_id;member_role:=membership.role;
 end loop;
 if member_count<>1 or company_id is null or member_role is null or member_role not in('admin','accountant') then raise exception 'MONTHLY_RATES_FORBIDDEN' using errcode='42501';end if;
 if p_expected_company_id is distinct from company_id or p_expected_user_id is distinct from actor_id then
  raise exception 'MONTHLY_RATES_CONTEXT_CHANGED' using errcode='42501';end if;
 if p_month is null or p_month!~'^[0-9]{4}-(0[1-9]|1[0-2])$' or left(p_month,4)='0000' then
  raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
 return actor_id;
end$$;

create or replace function snote_monthly_private.load_rates(p_expected_company_id uuid,p_expected_user_id uuid,p_month text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid;stored snote_monthly_private.dealer_unit_rates;
begin
 actor_id:=snote_monthly_private.actor(p_expected_company_id,p_expected_user_id,p_month);
 select * into stored from snote_monthly_private.dealer_unit_rates r where r.company_id=p_expected_company_id and r.month=p_month;
 return jsonb_build_object('companyId',p_expected_company_id,'userId',actor_id,'month',p_month,
  'version',case when found then stored.version else 0 end,'rates',case when found then stored.rates else '{}'::jsonb end);
end$$;

create or replace function snote_monthly_private.save_rates(p_expected_company_id uuid,p_expected_user_id uuid,p_month text,p_rates jsonb,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid;stored snote_monthly_private.dealer_unit_rates;valid jsonb;member_key text;
begin
 actor_id:=snote_monthly_private.actor(p_expected_company_id,p_expected_user_id,p_month);
 if p_expected_version is null or p_expected_version<0 then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
 valid:=snote_monthly_private.validate_rates(p_rates);
 insert into snote_monthly_private.dealer_unit_rates(company_id,month) values(p_expected_company_id,p_month) on conflict do nothing;
 select * into stored from snote_monthly_private.dealer_unit_rates r where r.company_id=p_expected_company_id and r.month=p_month for update;
 if stored.version<>p_expected_version then raise exception 'MONTHLY_RATES_CONFLICT' using errcode='40001';end if;
 -- Former/deleted/foreign dealers may remain as historical settings only when
 -- their existing entry is byte-for-byte equivalent. Omitting it is a change.
 for member_key in select jsonb_object_keys(stored.rates) union select jsonb_object_keys(valid) loop
  if stored.rates->member_key is not distinct from valid->member_key then continue;end if;
  perform 1 from public.zc_members m join auth.users u on u.id=m.user_id
   where m.user_id=member_key::uuid and m.company_id=p_expected_company_id and m.active is true and m.role in('admin','dealer')
    and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) for share of m,u;
  if not found then raise exception 'MONTHLY_RATES_MEMBER_UNAVAILABLE' using errcode='42501';end if;
 end loop;
 if stored.rates is distinct from valid then
  if stored.version=2147483647 then raise exception 'MONTHLY_RATES_INVALID_DATA' using errcode='22023';end if;
  update snote_monthly_private.dealer_unit_rates r set rates=valid,version=r.version+1,updated_at=clock_timestamp()
   where r.company_id=p_expected_company_id and r.month=p_month returning * into stored;
 end if;
 return jsonb_build_object('companyId',p_expected_company_id,'userId',actor_id,'month',p_month,'version',stored.version,'rates',stored.rates);
end$$;

create or replace function public.snote_monthly_dealer_rates_load(p_expected_company_id uuid,p_expected_user_id uuid,p_month text)
returns jsonb language sql security invoker set search_path='' as $$select snote_monthly_private.load_rates(p_expected_company_id,p_expected_user_id,p_month);$$;
create or replace function public.snote_monthly_dealer_rates_save(p_expected_company_id uuid,p_expected_user_id uuid,p_month text,p_rates jsonb,p_expected_version integer)
returns jsonb language sql security invoker set search_path='' as $$select snote_monthly_private.save_rates(p_expected_company_id,p_expected_user_id,p_month,p_rates,p_expected_version);$$;

revoke all on all functions in schema snote_monthly_private from public,anon,authenticated,service_role;
revoke all on function public.snote_monthly_dealer_rates_load(uuid,uuid,text),public.snote_monthly_dealer_rates_save(uuid,uuid,text,jsonb,integer) from public,anon,authenticated,service_role;
grant usage on schema snote_monthly_private to authenticated;
grant execute on function snote_monthly_private.load_rates(uuid,uuid,text),snote_monthly_private.save_rates(uuid,uuid,text,jsonb,integer) to authenticated;
grant execute on function public.snote_monthly_dealer_rates_load(uuid,uuid,text),public.snote_monthly_dealer_rates_save(uuid,uuid,text,jsonb,integer) to authenticated;
notify pgrst,'reload schema';
commit;
