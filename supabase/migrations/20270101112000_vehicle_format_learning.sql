-- Company-specific registration type observations. The provider catalogue,
-- price tables and the source cars JSON remain read-only to this feature.
begin;

create or replace function snote_catalog_private.format_token(p_text text)
returns text language sql immutable strict set search_path = ''
as $$
  select pg_catalog.translate(
    pg_catalog.replace(snote_taxonomy_private.label(pg_catalog.normalize(p_text, 'NFKC')), ' ', ''),
    'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
$$;

create or replace function snote_catalog_private.format_valid(p_code text)
returns boolean language sql immutable strict set search_path = ''
as $$
  select p_code collate "C" ~ '^[A-Z0-9][A-Z0-9.+/-]{1,29}$'
    and p_code !~ '[0-9]{7}'
    and pg_catalog.translate(p_code, '.+/-', '') collate "C" !~ '^[A-Z0-9]{13}[0-9]{4}$'
    and pg_catalog.translate(p_code, '.+/-', '') !~ '^[0-9]{7,}$'
$$;

-- Equality keys only. Never copy a VIN, plate, car ID, document, or owner
-- contact details into the observation table or return them from the RPC.
create or replace function snote_catalog_private.format_key(p_company uuid, p_raw text)
returns bytea language sql immutable strict set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(
    'snote-format-v1|' || p_company::text || '|' || pg_catalog.replace(snote_catalog_private.format_token(p_raw),'-',''), 'UTF8'))
$$;

-- This fingerprint becomes invalid on a relevant edit. Do not tie it to
-- the owner's dataset revision: a price edit affects the whole array.
create or replace function snote_catalog_private.format_source(p_company uuid, p_owner uuid, p_car jsonb)
returns bytea language sql immutable strict set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
    p_company, p_owner, p_car->'id', p_car->'make', p_car->'group',
    p_car->'vin', p_car->'plate', p_car->'registrationFormat',
    p_car#>'{taxonomyCatalogRef,datasetVersion}', p_car#>'{taxonomyCatalogRef,researchId}'
  )::text, 'UTF8'))
$$;

create table if not exists snote_catalog_private.vehicle_format_samples (
  sample_id uuid primary key default pg_catalog.gen_random_uuid(),
  company_id uuid not null references public.zc_companies(id) on delete cascade,
  dataset_version text not null references snote_catalog_private.datasets(dataset_version),
  format_code text not null check (snote_catalog_private.format_valid(format_code)),
  vin_key bytea check (pg_catalog.octet_length(vin_key) = 32),
  plate_key bytea check (pg_catalog.octet_length(plate_key) = 32),
  family_code text check (family_code collate "C" ~ '^[0-9]{3}/[0-9]{3}$'),
  confirmed_owner uuid,
  source_key bytea check (pg_catalog.octet_length(source_key) = 32),
  check (vin_key is not null or plate_key is not null),
  check ((confirmed_owner is null) = (source_key is null)),
  check (source_key is null or family_code is not null),
  unique (company_id, vin_key),
  unique (company_id, plate_key),
  unique (company_id, confirmed_owner, source_key)
);
alter table snote_catalog_private.vehicle_format_samples enable row level security;
revoke all on table snote_catalog_private.vehicle_format_samples from public, anon, authenticated, service_role;
create index if not exists vehicle_format_lookup on snote_catalog_private.vehicle_format_samples
  (company_id, dataset_version, format_code, family_code) where family_code is not null;

-- One transaction lock per company also serializes aliases submitted with
-- different format codes. A confirmation locks the source dataset FIRST,
-- matching the order used by the revocation trigger.
create or replace function snote_catalog_private.format_lock(p_company uuid)
returns void language sql volatile strict set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('snote-format-v1|' || p_company::text,0))
$$;

-- Both ordinary writes and recycle/share RPCs replace the owner's array.
-- Edits can invalidate votes, but cannot manufacture new confirmations.
create or replace function snote_catalog_private.revoke_vehicle_formats()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  cars jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from snote_catalog_private.vehicle_format_samples s
                 where s.company_id=old.company_id and s.confirmed_owner=old.owner_id) then
    return null;
  end if;
  if tg_op='UPDATE' and new.dataset='cars' and new.company_id=old.company_id
     and new.owner_id=old.owner_id and pg_catalog.jsonb_typeof(new.payload)='array' then
    cars := new.payload;
  end if;
  perform snote_catalog_private.format_lock(old.company_id);
  delete from snote_catalog_private.vehicle_format_samples s
    where s.company_id=old.company_id and s.confirmed_owner=old.owner_id
      and s.source_key not in (
        select snote_catalog_private.format_source(old.company_id, old.owner_id, c.item)
          from pg_catalog.jsonb_array_elements(cars) as c(item)
      );
  return null;
end;
$$;
drop trigger if exists snote_revoke_vehicle_formats on public.zc_datasets;
create trigger snote_revoke_vehicle_formats
  after update of payload, company_id, dataset, owner_id or delete on public.zc_datasets
  for each row when (old.dataset='cars')
  execute function snote_catalog_private.revoke_vehicle_formats();

create or replace function snote_catalog_private.vehicle_format_compare(
  p_expected_company_id uuid, p_format text, p_vin_key text, p_plate_key text, p_family_code text, p_car_id text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  ctx record;
  code text;
  family text := nullif(p_family_code,'');
  version_id text;
  vk bytea;
  pk bytea;
  owner_uid uuid;
  proof bytea;
  cars jsonb;
  car jsonb;
  car_count integer;
  server_vin text;
  server_plate text;
  server_family text;
  vin_row snote_catalog_private.vehicle_format_samples;
  plate_row snote_catalog_private.vehicle_format_samples;
  chosen snote_catalog_private.vehicle_format_samples;
  recorded boolean := false;
  samples integer;
  best integer;
  confirmed integer;
  winner text;
begin
  select * into strict ctx from snote_taxonomy_private.member(true);
  if ctx.company_id is distinct from p_expected_company_id then
    raise exception 'Company context changed' using errcode='42501';
  end if;
  if p_format is null or pg_catalog.octet_length(p_format)>256 then
    raise exception 'Invalid registration type' using errcode='22023';
  end if;
  code := snote_catalog_private.format_token(p_format);
  if not snote_catalog_private.format_valid(code)
     or p_vin_key collate "C" !~ '^[0-9a-f]{64}$'
     or p_plate_key collate "C" !~ '^[0-9a-f]{64}$'
     or p_vin_key=p_plate_key
     or family collate "C" !~ '^[0-9]{3}/[0-9]{3}$'
     or pg_catalog.char_length(p_car_id) not between 1 and 200 then
    raise exception 'Invalid format comparison' using errcode='22023';
  end if;
  vk := pg_catalog.decode(p_vin_key,'hex');
  pk := pg_catalog.decode(p_plate_key,'hex');

  select a.dataset_version into version_id
    from snote_catalog_private.active_dataset a
    join snote_catalog_private.datasets d using (dataset_version)
    where a.singleton and a.activated_at is not null and d.activated_at is not null for share of a;
  if not found then
    raise exception 'No active vehicle catalogue' using errcode='55000';
  end if;

  if family is not null and not exists (
    select 1 from snote_catalog_private.catalog_entries e
      where e.dataset_version=version_id
        and pg_catalog.jsonb_typeof(e.payload->'manufacturer_code')='string'
        and pg_catalog.jsonb_typeof(e.payload->'model_group_code')='string'
        and e.payload->>'manufacturer_code'=pg_catalog.split_part(family,'/',1)
        and e.payload->>'model_group_code'=pg_catalog.split_part(family,'/',2)
  ) then
    raise exception 'Unknown vehicle family' using errcode='22023';
  end if;

  if p_car_id is not null and (vk is not null or pk is not null) then
    select d.payload into cars from public.zc_datasets d
      where d.company_id=ctx.company_id and d.owner_id=ctx.actor_id and d.dataset='cars' for share;
    if not found or pg_catalog.jsonb_typeof(cars) is distinct from 'array' then
      raise exception 'Saved vehicle unavailable' using errcode='22023';
    end if;
    select pg_catalog.count(*), (pg_catalog.jsonb_agg(a.item))->0 into car_count, car
      from pg_catalog.jsonb_array_elements(cars) as a(item)
      where pg_catalog.jsonb_typeof(a.item->'id')='string' and a.item->>'id'=p_car_id;
    if car_count<>1 or pg_catalog.jsonb_typeof(car->'registrationFormat') is distinct from 'string'
       or snote_catalog_private.format_token(car->>'registrationFormat') is distinct from code then
      raise exception 'Saved vehicle mismatch' using errcode='22023';
    end if;

    -- A family-only selection has no trim reference. Require the exact saved
    -- maker and group to map to one provider identity. Validate any linked
    -- trim against that same maker, group and active version as well.
    select case when pg_catalog.count(distinct x.family_id)=1 then pg_catalog.min(x.family_id) end
      into server_family from (
        select (e.payload->>'manufacturer_code')||'/'||(e.payload->>'model_group_code') as family_id
          from snote_catalog_private.catalog_entries e
          where e.dataset_version=version_id
            and e.payload->>'manufacturer_value'=car->>'make'
            and e.payload->>'model_group_value'=car->>'group'
            and (car->'taxonomyCatalogRef' is null or car->'taxonomyCatalogRef'='null'::jsonb
              or (car#>>'{taxonomyCatalogRef,datasetVersion}'=version_id
                  and car#>>'{taxonomyCatalogRef,researchId}'=e.research_id))
      ) x;
    if server_family is null or server_family collate "C" !~ '^[0-9]{3}/[0-9]{3}$'
       or (family is not null and family<>server_family) then
      raise exception 'Saved vehicle family mismatch' using errcode='22023';
    end if;
    server_vin := pg_catalog.replace(snote_catalog_private.format_token(car->>'vin'),'-','');
    server_plate := pg_catalog.replace(snote_catalog_private.format_token(car->>'plate'),'-','');
    if server_vin collate "C" ~ '^[A-HJ-NPR-Z0-9]{13}[0-9]{4}$' and server_vin ~ '[A-Z]' then
      server_vin := pg_catalog.encode(snote_catalog_private.format_key(ctx.company_id,server_vin),'hex');
    else server_vin := null;
    end if;
    if server_plate collate "C" ~ '^([가-힣]{2})?[0-9]{2,3}[가-힣][0-9]{4}$' then
      server_plate := pg_catalog.encode(snote_catalog_private.format_key(ctx.company_id,server_plate),'hex');
    else server_plate := null;
    end if;
    if (vk is not null and p_vin_key is distinct from server_vin)
       or (pk is not null and p_plate_key is distinct from server_plate) then
      raise exception 'Saved vehicle key mismatch' using errcode='22023';
    end if;
    vk := pg_catalog.decode(server_vin,'hex');
    pk := pg_catalog.decode(server_plate,'hex');
    -- A caller without an independent classification must not feed the
    -- learned answer back through a saved car as another vote.
    if family is not null then
      owner_uid := ctx.actor_id;
      proof := snote_catalog_private.format_source(ctx.company_id,owner_uid,car);
    end if;
  end if;

  perform snote_catalog_private.format_lock(ctx.company_id);
  <<observe>>
  begin
    exit observe when vk is null and pk is null;
    -- The hash payload has no type tag. Refuse the same key in both slots.
    if exists (select 1 from snote_catalog_private.vehicle_format_samples s
               where s.company_id=ctx.company_id and (s.vin_key=pk or s.plate_key=vk)) then
      raise exception 'Invalid key kind' using errcode='22023';
    end if;
    select * into vin_row from snote_catalog_private.vehicle_format_samples s
      where s.company_id=ctx.company_id and s.vin_key=vk;
    select * into plate_row from snote_catalog_private.vehicle_format_samples s
      where s.company_id=ctx.company_id and s.plate_key=pk;
    -- A reissued plate must never merge two VINs or move a prior vote.
    if vk is not null and plate_row.vin_key is not null and plate_row.vin_key<>vk then
      pk := null;
      plate_row := null;
    end if;
    if vin_row.sample_id is not null then
      chosen := vin_row;
    else
      chosen := plate_row;
    end if;
    if chosen.source_key is not null then
      -- Only the same saved source can renew a vote after a catalogue
      -- change. A separate scan must not move or reclassify it.
      exit observe when chosen.source_key is distinct from proof or chosen.dataset_version=version_id;
    end if;
    if vin_row.sample_id is not null and plate_row.sample_id is not null
       and vin_row.sample_id<>plate_row.sample_id then
      -- Two previously separate partial reads have now been linked. Refuse
      -- to merge incompatible evidence unless the saved car proves the link.
      exit observe when plate_row.source_key is not null;
      exit observe when proof is null and (vin_row.plate_key is not null
        or vin_row.format_code<>code or plate_row.format_code<>code
        or vin_row.dataset_version<>version_id or plate_row.dataset_version<>version_id
        or (vin_row.family_code is not null and plate_row.family_code is not null
            and vin_row.family_code<>plate_row.family_code));
      delete from snote_catalog_private.vehicle_format_samples where sample_id=plate_row.sample_id;
      recorded := true;
      if proof is null then
        family := coalesce(vin_row.family_code,plate_row.family_code,family);
      end if;
    end if;
    if chosen.sample_id is null then
      insert into snote_catalog_private.vehicle_format_samples
        (company_id,dataset_version,format_code,vin_key,plate_key,family_code,confirmed_owner,source_key)
        values(ctx.company_id,version_id,code,vk,pk,family,owner_uid,proof);
      recorded := true;
    else
      if proof is null then
        -- A scan can fill a gap, never replace a prior independent vote.
        if chosen.family_code is not null and chosen.dataset_version=version_id then
          family := chosen.family_code;
        end if;
        exit observe when chosen.format_code<>code and chosen.family_code is not null;
        vk := coalesce(chosen.vin_key,vk);
        pk := coalesce(chosen.plate_key,pk);
      else
        -- A partially populated saved car must not release the missing
        -- alias for a second vote on a later single-identifier scan.
        vk := coalesce(vk,chosen.vin_key);
        pk := coalesce(pk,chosen.plate_key);
      end if;
      update snote_catalog_private.vehicle_format_samples s
        set dataset_version=version_id,format_code=code,vin_key=vk,plate_key=pk,
            family_code=family,confirmed_owner=owner_uid,source_key=proof
        where s.sample_id=chosen.sample_id
          and (s.dataset_version,s.format_code,s.vin_key,s.plate_key,s.family_code,s.source_key)
            is distinct from (version_id,code,vk,pk,family,proof);
      recorded := recorded or found;
    end if;
  end observe;

  -- Only independently classified rows in this active snapshot vote. A
  -- tie never reaches a strict majority, even when three families compete.
  with votes as (
    select s.family_code, pg_catalog.count(*) as n, pg_catalog.count(s.source_key) as verified
      from snote_catalog_private.vehicle_format_samples s
      where s.company_id=ctx.company_id and s.dataset_version=version_id
        and s.format_code=code and s.family_code is not null
      group by s.family_code
  )
  select coalesce(sum(n),0),coalesce(max(n),0),coalesce(sum(verified),0),
    (pg_catalog.array_agg(family_code order by n desc,family_code))[1]
    into samples,best,confirmed,winner from votes;
  return pg_catalog.jsonb_build_object(
    'sampleCount',samples,'topCount',best,'confirmedCount',confirmed,
    'familyCode',case when samples>=5 and best*2>samples then winner end,'recorded',recorded);
end;
$$;

create or replace function public.snote_vehicle_format_compare(
  p_expected_company_id uuid, p_format text, p_vin_key text default null, p_plate_key text default null,
  p_family_code text default null, p_car_id text default null
)
returns jsonb language sql security invoker set search_path = ''
as $$
  select snote_catalog_private.vehicle_format_compare(
    p_expected_company_id,p_format,p_vin_key,p_plate_key,p_family_code,p_car_id)
$$;

revoke all on function snote_catalog_private.format_token(text),
  snote_catalog_private.format_valid(text), snote_catalog_private.format_key(uuid,text),
  snote_catalog_private.format_source(uuid,uuid,jsonb), snote_catalog_private.format_lock(uuid),
  snote_catalog_private.revoke_vehicle_formats(),
  snote_catalog_private.vehicle_format_compare(uuid,text,text,text,text,text),
  public.snote_vehicle_format_compare(uuid,text,text,text,text,text)
  from public,anon,authenticated,service_role;
grant usage on schema snote_catalog_private to authenticated;
grant execute on function snote_catalog_private.vehicle_format_compare(uuid,text,text,text,text,text),
  public.snote_vehicle_format_compare(uuid,text,text,text,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
