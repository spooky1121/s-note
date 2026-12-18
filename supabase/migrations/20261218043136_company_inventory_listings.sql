-- A separate, read-only projection for the company listings menu. Existing
-- vehicle, customer, media and sharing grants/policies are not broadened.
begin;

create or replace function snote_private.company_listings(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare
  actor uuid := auth.uid();
  item record;
  source jsonb;
  safe jsonb;
  result jsonb[] := array[]::jsonb[];
  value jsonb;
  text_value text;
  key text;
  alias_key text;
  maximum integer;
  amount numeric;
  price numeric;
  count_rows integer := 0;
  fields constant text[] := array['model','plate','make','group','generation','grade','subgrade',
    'year','yearMonth','km','color','fuel','transmission','displacement','vin',
    'registrationFormat','manufactureYearMonth','parkingLocation'];
begin
  if p_company is null or actor is null
    or auth.jwt()->>'role' is distinct from 'authenticated'
    or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
    or not exists(select 1 from auth.users u
      where u.id=actor and u.email_confirmed_at is not null and u.deleted_at is null
        and u.is_anonymous is not true and (u.banned_until is null or u.banned_until<=now()))
    or not exists(select 1 from public.zc_members m
      where m.user_id=actor and m.company_id=p_company and m.active
        and m.role in('dealer','admin','accountant')) then
    raise exception 'COMPANY_LISTINGS_FORBIDDEN' using errcode='42501';
  end if;

  -- Treat an invalid authoritative dataset as unavailable, not an empty company.
  if exists(select 1 from public.zc_datasets d where d.company_id=p_company
    and d.dataset='cars' and d.owner_id is not null
    and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
    and jsonb_typeof(d.payload) is distinct from 'array') then
    raise exception 'COMPANY_LISTINGS_INVALID_DATA' using errcode='22023';
  end if;

  for item in
    with source as (
      select d.owner_id, c.value as car, c.value->>'id' as id
      from public.zc_datasets d cross join lateral jsonb_array_elements(
        case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end) c(value)
      where d.company_id=p_company and d.dataset='cars' and d.owner_id is not null
        and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
        and jsonb_typeof(c.value)='object' and jsonb_typeof(c.value->'id')='string'
        and char_length(c.value->>'id') between 1 and 200 and btrim(c.value->>'id')<>''
        and (c.value->>'id') !~ '[[:cntrl:]]'
    )
    select s.*, count(*) over(partition by s.owner_id,s.id) as duplicates,
      case when char_length(btrim(m.display_name)) between 1 and 80
        and m.display_name !~ '[[:cntrl:]]' then btrim(m.display_name)
        when m.user_id is not null then '딜러' else '이전 직원' end as dealer_name
    from source s left join public.zc_members m
      on m.company_id=p_company and m.user_id=s.owner_id
    order by s.owner_id,s.id
  loop
    if item.duplicates <> 1 then
      raise exception 'COMPANY_LISTINGS_AMBIGUOUS' using errcode='22023';
    end if;
    source := item.car;
    if jsonb_typeof(source->'status') is distinct from 'string'
      or (source->>'status') not in('판매중','계약중','매입진행','수리중') then continue; end if;
    -- A current vehicle trash entry wins over a corrupt/stale live copy. Customer
    -- or individual image trash does not hide an otherwise active vehicle.
    if exists(select 1 from snote_private.recycle_bin r where r.company_id=p_company
      and r.owner_id=item.owner_id and r.car_id=item.id and r.kind='vehicle' and r.restored_at is null) then continue; end if;
    count_rows := count_rows+1;
    if count_rows>5000 then
      raise exception 'COMPANY_LISTINGS_TOO_LARGE' using errcode='54000';
    end if;
    -- Only authoritative dataset ownership and a company-scoped staff name are
    -- exposed. The editable payload's ownerId/dealerName are never trusted.
    safe := jsonb_build_object('id',item.id,'ownerId',item.owner_id,'dealerName',item.dealer_name,
      'status',case when source->>'status'='계약중' then '계약중' else '판매중' end,
      'sell',null,'moneyUnit','KRW');
    foreach key in array fields loop
      value := source->key;
      maximum := case key when 'model' then 200 when 'plate' then 30 when 'year' then 4
        when 'yearMonth' then 7 when 'manufactureYearMonth' then 7 when 'km' then 30
        when 'color' then 60 when 'fuel' then 60 when 'transmission' then 60
        when 'displacement' then 30 when 'vin' then 40 when 'parkingLocation' then 120
        when 'grade' then 150 when 'subgrade' then 150 else 100 end;
      text_value := '';
      if jsonb_typeof(value)='string' or (key in('year','km','displacement') and jsonb_typeof(value)='number') then
        text_value := btrim(source->>key);
        if char_length(text_value)>maximum or text_value ~ '[[:cntrl:]]' then text_value := ''; end if;
      end if;
      if key='make' and text_value='' then
        foreach alias_key in array array['brand','manufacturer'] loop
          if jsonb_typeof(source->alias_key)='string'
            and char_length(btrim(source->>alias_key)) between 1 and maximum
            and (source->>alias_key) !~ '[[:cntrl:]]' then
            text_value := btrim(source->>alias_key);
            exit;
          end if;
        end loop;
      end if;
      if key='year' and text_value !~ '^[12][0-9]{3}$' then text_value := ''; end if;
      if key in('yearMonth','manufactureYearMonth') and text_value !~ '^[12][0-9]{3}-(0[1-9]|1[0-2])$' then text_value := ''; end if;
      if key='km' and text_value !~ '^([0-9]{1,9}|[0-9]{1,3}(,[0-9]{3}){1,2})$' then text_value := ''; end if;
      safe := safe || jsonb_build_object(key,text_value);
    end loop;
    value := source->'sell';
    if jsonb_typeof(value) in('number','string') and char_length(source->>'sell')<=48
      and btrim(source->>'sell') ~ '^\+?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]{1,2})?$'
      and (not(source ? 'moneyUnit') or source->'moneyUnit'='null'::jsonb
        or (jsonb_typeof(source->'moneyUnit')='string' and source->>'moneyUnit' in('KRW','legacy'))) then
      amount := (btrim(source->>'sell'))::numeric;
      price := case when source->>'moneyUnit'='KRW' then amount else round(amount*10000) end;
      if price between 0 and 1000000000000 and price=trunc(price) then
        safe := safe || jsonb_build_object('sell',price);
      end if;
    end if;
    result := array_append(result,safe);
  end loop;
  return jsonb_build_object('companyId',p_company,'complete',true,'vehicles',to_jsonb(result));
end;
$fn$;

create or replace function public.snote_company_listings(p_company uuid)
returns jsonb language sql stable security invoker set search_path='' as $fn$
  select snote_private.company_listings(p_company);
$fn$;

revoke all on function snote_private.company_listings(uuid) from public,anon,authenticated,service_role;
revoke all on function public.snote_company_listings(uuid) from public,anon,authenticated,service_role;
grant usage on schema snote_private to authenticated;
grant execute on function snote_private.company_listings(uuid) to authenticated;
grant execute on function public.snote_company_listings(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
