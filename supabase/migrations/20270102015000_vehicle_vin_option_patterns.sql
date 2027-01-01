-- The confirmed observation and the saved vehicle remain the only durable
-- sources. Live projections cannot retain a deleted vehicle's serial or
-- continue counting a revoked, reclassified or superseded observation.
begin;

create or replace view snote_catalog_private.vehicle_vin_option_samples
with (security_invoker = true, security_barrier = true) as
with linked as (
  select s.company_id, s.dataset_version, s.family_code, s.format_code, s.vin_key,
         c.item, pg_catalog.count(*) over (partition by s.sample_id) as copies
  from snote_catalog_private.vehicle_format_samples s
  join snote_catalog_private.active_dataset a
    on a.singleton and a.dataset_version = s.dataset_version and a.activated_at is not null
  join public.zc_datasets d
    on d.dataset = 'cars' and d.company_id = s.company_id and d.owner_id = s.confirmed_owner
  cross join lateral pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(d.payload) = 'array' then d.payload else '[]'::jsonb end
  ) c(item)
  where s.source_key is not null and s.vin_key is not null
    and s.source_key = snote_catalog_private.format_source(d.company_id, d.owner_id, c.item)
)
select l.company_id, l.dataset_version, l.family_code, l.format_code,
       e.payload->>'model_code' as model_code, e.research_id,
       pg_catalog.left(v.code, 11) as vin_prefix
from linked l
join snote_catalog_private.catalog_entries e
  on e.dataset_version = l.dataset_version
 and e.dataset_version = l.item#>>'{taxonomyCatalogRef,datasetVersion}'
 and e.research_id = l.item#>>'{taxonomyCatalogRef,researchId}'
cross join lateral (
  select pg_catalog.replace(snote_catalog_private.format_token(l.item->>'vin'), '-', '') as code
) v
where l.copies = 1
  and pg_catalog.jsonb_typeof(l.item->'vin') = 'string'
  and v.code collate "C" ~ '^[A-HJ-NPR-Z0-9]{13}[0-9]{4}$' and v.code collate "C" ~ '[A-Z]'
  and l.vin_key = snote_catalog_private.format_key(l.company_id, v.code)
  and pg_catalog.jsonb_typeof(l.item->'registrationEvidence') = 'object'
  and coalesce(l.item#>'{registrationEvidence,reviewed}', 'true'::jsonb) = 'true'::jsonb
  and coalesce(l.item#>'{registrationEvidence,conflicts}', '[]'::jsonb) = '[]'::jsonb
  and coalesce(l.item#>'{registrationEvidence,recheckSeat}', 'false'::jsonb) = 'false'::jsonb
  and coalesce(l.item#>'{registrationEvidence,restoredVin}', 'false'::jsonb) = 'false'::jsonb
  and coalesce(l.item#>'{registrationEvidence,assisted}', 'false'::jsonb) = 'false'::jsonb
  and l.format_code = snote_catalog_private.format_token(l.item#>>'{registrationEvidence,format}')
  and l.family_code = (e.payload->>'manufacturer_code') || '/' || (e.payload->>'model_group_code')
  and nullif(e.payload->>'model_code', '') is not null
  and l.item->>'make' = snote_taxonomy_private.label(e.payload->>'manufacturer_value')
  and l.item->>'group' = snote_taxonomy_private.label(e.payload->>'model_group_value')
  and l.item->>'generation' = snote_taxonomy_private.label(e.payload->>'model_value')
  and coalesce(l.item->>'grade','') = coalesce(snote_taxonomy_private.label(e.payload->>'badge_value'),'')
  and coalesce(l.item->>'subgrade','') = coalesce(snote_taxonomy_private.label(e.payload->>'badge_detail_value'),'');

-- The upstream UNIQUE(company_id, vin_key) gives each VIN one vote. A trim
-- needs five independent vehicles in the same generation, WMI, year code
-- and plant. Report a possible option difference only when two such trims
-- have distinct, unanimous letters at the same descriptor position.
create or replace view snote_catalog_private.vehicle_vin_option_patterns
with (security_invoker = true, security_barrier = true) as
with positions as (
  select company_id, dataset_version, family_code, format_code, model_code, research_id,
         pg_catalog.left(vin_prefix,3) as wmi, pg_catalog.substr(vin_prefix,10,2) as year_plant,
         p.pos, pg_catalog.count(*) as vehicles,
         case when pg_catalog.count(distinct pg_catalog.substr(vin_prefix,p.pos,1)) = 1
              then pg_catalog.min(pg_catalog.substr(vin_prefix,p.pos,1)) end as consensus
  from snote_catalog_private.vehicle_vin_option_samples
  cross join pg_catalog.generate_series(4,9) p(pos)
  group by company_id, dataset_version, family_code, format_code, model_code, research_id, wmi, year_plant, p.pos
  having pg_catalog.count(*) >= 5
), compared as (
  select *, pos between 4 and 8 and consensus is not null
            and pg_catalog.min(consensus) over peers <> pg_catalog.max(consensus) over peers as differs
  from positions
  window peers as (partition by company_id, dataset_version, family_code, format_code, model_code, wmi, year_plant, pos)
)
select company_id, dataset_version, family_code, format_code, model_code, research_id, vehicles,
       -- Position 9 may be a check digit. It cannot be inferred from a trim.
       wmi || pg_catalog.string_agg(coalesce(consensus,'?'), '' order by pos)
              filter (where pos < 9) || '?' || year_plant as prefix_pattern,
       coalesce(pg_catalog.array_agg(pos order by pos) filter (where consensus is null), '{}'::integer[]) as variable_positions,
       coalesce(pg_catalog.array_agg(pos order by pos) filter (where differs), '{}'::integer[]) as option_positions
from compared
group by company_id, dataset_version, family_code, format_code, model_code, research_id, vehicles, wmi, year_plant;

revoke all on snote_catalog_private.vehicle_vin_option_samples,
  snote_catalog_private.vehicle_vin_option_patterns from public, anon, authenticated, service_role;
commit;
