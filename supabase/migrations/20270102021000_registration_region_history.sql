-- Private OCR-region outcomes. No images, answers, identifiers, free-form
-- labels or cross-user equality keys. This history cannot vote on a family.
begin;

create or replace function snote_catalog_private.region_key(
  company uuid, actor uuid, kind text, raw_value text
) returns bytea language sql immutable strict set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(
    'snote-region-v1|' || company::text || '|' || actor::text || '|' || kind || '|' || raw_value, 'UTF8'))
$$;

create or replace function snote_catalog_private.valid_region_outcomes(outcomes jsonb)
returns boolean language sql immutable strict set search_path = ''
as $$
  select case when pg_catalog.jsonb_typeof(outcomes) = 'object' then
    outcomes ?& array['vin','year','seats','spec']
    and outcomes - array['vin','year','seats','spec'] = '{}'::jsonb
    and not exists (
      select 1 from pg_catalog.jsonb_each_text(outcomes) r
      where r.value is null or r.value not in ('direct','retry','missing','corrected','assisted','unreadable')
    ) else false end
$$;

create table if not exists snote_catalog_private.registration_region_history (
  company_id uuid not null references public.zc_companies(id) on delete cascade,
  owner_key bytea not null check (pg_catalog.octet_length(owner_key) = 32),
  document_key bytea not null check (pg_catalog.octet_length(document_key) = 32),
  car_key bytea not null check (pg_catalog.octet_length(car_key) = 32),
  vehicle_key bytea not null check (pg_catalog.octet_length(vehicle_key) = 32),
  plate_key bytea check (pg_catalog.octet_length(plate_key) = 32),
  revision integer not null check (revision > 0),
  event_no bigint generated always as identity,
  observed_at timestamptz not null default pg_catalog.clock_timestamp(),
  layout text not null check (layout in ('legacy','modern','unknown')),
  regions jsonb not null check (snote_catalog_private.valid_region_outcomes(regions)),
  primary key (company_id, owner_key, document_key, revision)
);
alter table snote_catalog_private.registration_region_history enable row level security;
revoke all on snote_catalog_private.registration_region_history from public, anon, authenticated, service_role;
revoke all on sequence snote_catalog_private.registration_region_history_event_no_seq from public, anon, authenticated, service_role;
create index if not exists registration_region_latest on snote_catalog_private.registration_region_history
  (company_id,owner_key,car_key,event_no desc);

create or replace function snote_catalog_private.registration_region_observe(
  p_expected_company_id uuid, p_document_key text, p_layout text, p_regions jsonb, p_car_id text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  ctx record;
  owner_digest bytea;
  doc_digest bytea;
  car_digest bytea;
  vehicle_digest bytea;
  plate_digest bytea;
  cars jsonb;
  car jsonb;
  matches integer;
  vin text;
  plate text;
  prev snote_catalog_private.registration_region_history;
  next_revision integer;
begin
  select * into strict ctx from snote_taxonomy_private.member(true);
  if ctx.company_id is distinct from p_expected_company_id then
    raise exception 'Company context changed' using errcode='42501';
  end if;
  if p_document_key is null or p_document_key collate "C" !~ '^[a-f0-9]{64}$'
     or p_layout is null or p_layout not in ('legacy','modern','unknown')
     or p_car_id is null or pg_catalog.char_length(p_car_id) not between 1 and 200
     or not coalesce(snote_catalog_private.valid_region_outcomes(p_regions),false) then
    raise exception 'Invalid registration region observation' using errcode='22023';
  end if;

  -- Only the caller's acknowledged, uniquely identified saved row can
  -- contribute. Never trust an identity or an actor supplied by a client.
  select d.payload into cars from public.zc_datasets d
    where d.company_id=ctx.company_id and d.owner_id=ctx.actor_id and d.dataset='cars' for share;
  if pg_catalog.jsonb_typeof(cars) is distinct from 'array' then
    raise exception 'Saved vehicle unavailable' using errcode='22023';
  end if;
  select pg_catalog.count(*), (pg_catalog.jsonb_agg(c.item))->0 into matches,car
    from pg_catalog.jsonb_array_elements(cars) c(item)
    where pg_catalog.jsonb_typeof(c.item->'id')='string' and c.item->>'id'=p_car_id;
  if matches<>1 or car#>'{registrationEvidence,reviewed}' is distinct from 'true'::jsonb then
    raise exception 'Saved vehicle unavailable' using errcode='22023';
  end if;
  owner_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'owner','');
  doc_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'document',p_document_key);
  car_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'car',p_car_id);
  vin := pg_catalog.replace(snote_catalog_private.format_token(car->>'vin'),'-','');
  plate := pg_catalog.replace(snote_catalog_private.format_token(car->>'plate'),'-','');
  if pg_catalog.jsonb_typeof(car->'vin')='string' and vin collate "C" ~ '^[A-HJ-NPR-Z0-9]{13}[0-9]{4}$'
     and vin collate "C" ~ '[A-Z]' then
    vehicle_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'vin',vin);
  end if;
  if pg_catalog.jsonb_typeof(car->'plate')='string'
     and plate collate "C" ~ '^([가-힣]{2})?[0-9]{2,3}[가-힣][0-9]{4}$' then
    plate_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'plate',plate);
    vehicle_digest := coalesce(vehicle_digest,plate_digest);
  end if;
  if vehicle_digest is null then
    raise exception 'Saved vehicle identity unavailable' using errcode='22023';
  end if;
  -- A saved assisted handoff is never independent evidence, even when
  -- a stale client labels it direct.
  if coalesce(car#>'{registrationEvidence,assisted}', 'false'::jsonb) <> 'false'::jsonb
     or coalesce(car#>'{registrationEvidence,conflicts}', '[]'::jsonb) <> '[]'::jsonb
     or coalesce(car#>'{registrationEvidence,restoredVin}', 'false'::jsonb) <> 'false'::jsonb
     or coalesce(car#>'{registrationEvidence,recheckSeat}', 'false'::jsonb) <> 'false'::jsonb then
    p_regions := '{"vin":"assisted","year":"assisted","seats":"assisted","spec":"assisted"}';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'snote-region-v1|' || pg_catalog.encode(owner_digest,'hex'),0));
  select h.* into prev from snote_catalog_private.registration_region_history h
    where h.company_id=ctx.company_id and h.owner_key=owner_digest and h.document_key=doc_digest
    order by h.revision desc limit 1;
  if found then
    if prev.car_key<>car_digest and prev.vehicle_key<>vehicle_digest then
      raise exception 'Document belongs to a different vehicle' using errcode='22023';
    end if;
    if prev.layout=p_layout and prev.regions=p_regions and prev.vehicle_key=vehicle_digest
       and prev.plate_key is not distinct from plate_digest then
      return pg_catalog.jsonb_build_object('recorded',false,'revision',prev.revision);
    end if;
  end if;
  next_revision := coalesce(prev.revision,0)+1;
  insert into snote_catalog_private.registration_region_history
    (company_id,owner_key,document_key,car_key,vehicle_key,plate_key,revision,layout,regions)
    values (ctx.company_id,owner_digest,doc_digest,car_digest,vehicle_digest,plate_digest,next_revision,p_layout,p_regions);
  return pg_catalog.jsonb_build_object('recorded',true,'revision',next_revision);
end;
$$;

create or replace function snote_catalog_private.registration_region_stats(p_expected_company_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  ctx record;
  owner_digest bytea;
  result jsonb;
begin
  select * into strict ctx from snote_taxonomy_private.member(true);
  if ctx.company_id is distinct from p_expected_company_id then
    raise exception 'Company context changed' using errcode='42501';
  end if;
  owner_digest := snote_catalog_private.region_key(ctx.company_id,ctx.actor_id,'owner','');
  -- Select the latest observation before filtering status. An assisted
  -- correction must also retire any earlier direct vote. Multiple uploads
  -- and duplicate rows cannot add weight. Compute all ranks together so
  -- that a later VIN correction cannot resurrect an older document or plate.
  with ranked as (
    select layout, regions,
      pg_catalog.row_number() over (partition by document_key order by event_no desc) as doc_rank,
      pg_catalog.row_number() over (partition by car_key order by event_no desc) as car_rank,
      pg_catalog.row_number() over (partition by vehicle_key order by event_no desc) as vehicle_rank,
      pg_catalog.row_number() over (partition by coalesce(plate_key,vehicle_key) order by event_no desc) as plate_rank
    from snote_catalog_private.registration_region_history
    where company_id=ctx.company_id and owner_key=owner_digest
  ), latest as (
    select layout,regions from ranked
    where doc_rank=1 and car_rank=1 and vehicle_rank=1 and plate_rank=1
  ), cells as (
    select l.layout, f.field, pg_catalog.jsonb_build_object(
      'direct', pg_catalog.count(*) filter (where r.regions->>f.field='direct'),
      'retry', pg_catalog.count(*) filter (where r.regions->>f.field='retry'),
      'missing', pg_catalog.count(*) filter (where r.regions->>f.field='missing'),
      'corrected', pg_catalog.count(*) filter (where r.regions->>f.field='corrected')
    ) as counts
    from (values ('legacy'),('modern'),('unknown')) l(layout)
    cross join (values ('vin'),('year'),('seats'),('spec')) f(field)
    left join latest r on r.layout=l.layout
    group by l.layout,f.field
  ), grouped as (
    select layout, pg_catalog.jsonb_object_agg(field,counts) as fields from cells group by layout
  )
  select pg_catalog.jsonb_object_agg(layout,fields) into result from grouped;
  return result;
end;
$$;

create or replace function public.snote_registration_region_observe(
  p_expected_company_id uuid, p_document_key text, p_layout text, p_regions jsonb, p_car_id text
) returns jsonb language sql security invoker set search_path = ''
as $$
  select snote_catalog_private.registration_region_observe(
    p_expected_company_id,p_document_key,p_layout,p_regions,p_car_id)
$$;
create or replace function public.snote_registration_region_stats(p_expected_company_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$
  select snote_catalog_private.registration_region_stats(p_expected_company_id)
$$;
revoke all on function
  snote_catalog_private.region_key(uuid,uuid,text,text),
  snote_catalog_private.valid_region_outcomes(jsonb),
  snote_catalog_private.registration_region_observe(uuid,text,text,jsonb,text),
  snote_catalog_private.registration_region_stats(uuid),
  public.snote_registration_region_observe(uuid,text,text,jsonb,text),
  public.snote_registration_region_stats(uuid)
from public, anon, authenticated, service_role;
grant usage on schema snote_catalog_private to authenticated;
grant execute on function
  snote_catalog_private.registration_region_observe(uuid,text,text,jsonb,text),
  snote_catalog_private.registration_region_stats(uuid),
  public.snote_registration_region_observe(uuid,text,text,jsonb,text),
  public.snote_registration_region_stats(uuid)
to authenticated;
notify pgrst, 'reload schema';
commit;
