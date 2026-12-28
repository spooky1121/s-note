-- Preserve the authenticated projection. Only look up approved references.
-- No customer rows, photo metadata, saved taxonomy references or grants change.
begin;
create or replace function snote_catalog_private.model_image_lookup(p_models jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  result jsonb;
begin
  perform 1 from snote_taxonomy_private.member(false);
  if pg_catalog.jsonb_typeof(p_models) is distinct from 'array'
     or pg_catalog.octet_length(p_models::text) > 32768
     or pg_catalog.jsonb_array_length(p_models) not between 1 and 16 then
    raise exception 'Invalid image lookup' using errcode='22023';
  end if;
  with requested as materialized (
    select ord-1 as idx, item->>'make' as make, item->>'id' as rid, item->>'version' as version,
      item->>'variant' as variant,
      case when item->>'fallback' ~ '^[0-9]{4}$' then item->>'fallback' end as fallback,
      (item->'legacy'='true'::jsonb and coalesce(item->>'id','')='') is true as legacy,
      translate(lower(item->>'generation'),' -()._·','') as generation,
      translate(lower(coalesce(item->>'family','')),' -()._·','') as family,
      translate(lower(coalesce(item->>'grade','')),E' \t-()_·','') as grade,
      translate(lower(coalesce(item->>'subgrade','')),E' \t-()_·','') as subgrade
    from jsonb_array_elements(p_models) with ordinality as q(item,ord)
    where jsonb_typeof(item)='object'
  ), candidates as (
    select r.idx, r.legacy, r.variant, r.make, r.generation, e.dataset_version,
      b.image_sha256 as hash, e.payload->>'model_code' as code, e.payload->>'badge_value' as badge,
      (r.grade='' or r.grade=translate(lower(coalesce(e.payload->>'badge_value','')),E' \t-()_·',''))
      and (r.subgrade='' or r.subgrade=translate(lower(coalesce(e.payload->>'badge_detail_value','')),E' \t-()_·','')) as exact_trim
    from requested r
    join snote_catalog_private.catalog_entries e
      on e.payload->>'manufacturer_value'=r.make
      and translate(lower(e.payload->>'model_value'),' -()._·','')=r.generation
    join snote_catalog_private.active_dataset a
      on a.dataset_version=e.dataset_version and a.singleton and a.activated_at is not null
    left join snote_catalog_private.active_model_images b
      on b.dataset_version=e.dataset_version and b.research_id=e.research_id
    where r.make<>'' and r.generation<>'' and (coalesce(r.version,'')='' or r.version=e.dataset_version)
      and (coalesce(r.rid,'')='' or r.rid=e.research_id)
      and (r.family='' or r.family=translate(lower(e.payload->>'model_group_value'),' -()._·',''))
  ), ranked as (
    select c.*, bool_or(c.exact_trim) over (partition by c.idx) as known_trim
    from candidates c
  ), qualified as (
    -- No estimate across generations. Ignore an obsolete trim name only when
    -- all grades in the identified model agree, or the body is independently known.
    select idx, min(hash) as hash
    from ranked
    where exact_trim or (legacy and not known_trim)
    group by idx
    having count(*)=count(hash) and min(hash)=max(hash)
  ), exceptions as (
    -- Reviewed body variants and same-generation facelifts for display only.
    -- Bind both catalog codes and the photo to the pinned dataset. Never
    -- change the exact grade bindings in model_image_entries.
    select distinct c.idx, i.image_sha256 as hash
    from ranked c
    join (values
      ('벤츠','072','w213-sedan','0002','072','matched'),
      ('포르쉐','018','cayenne-suv','0055','018','matched'),
      ('포르쉐','020','taycan-sedan','0165','020','matched'),
      ('포르쉐','014','boxster','0550','014','matched'),
      ('테슬라','004','juniper','0034','004','matched'),
      ('테슬라','003','highland','0070','003','conditional'),
      ('테슬라','001','model-s','0473','001','matched'),
      ('기아','160','nq5','0170','180','matched'),
      ('기아','161','nq5','0170','181','matched'),
      ('기아','080','hm','0054','148','matched'),
      ('기아','123','hm','0054','148','matched'),
      ('기아','099','tam-car','0023','167','matched'),
      ('기아','134','tam-car','0023','167','matched'),
      ('기아','172','tam-car','0023','167','matched'),
      ('기아','189','tam-car','0023','167','matched')
    ) as rule(maker,code,variant,photo,photo_code,state)
      on (c.make,c.code,c.variant)=(rule.maker,rule.code,rule.variant)
    join snote_catalog_private.model_images i
      on i.manufacturer=rule.maker and rule.photo_code=any(i.model_codes)
      and left(i.source_name,4)=rule.photo and i.status=rule.state
    where c.dataset_version='bravi-20261210-v1'
      and (c.exact_trim or (c.legacy and not c.known_trim))
      and (c.make in ('기아','테슬라') or (c.legacy and (not c.known_trim or c.hash is not null)))
      and not (c.variant='juniper' and c.badge like 'L %')
      and not (c.variant='tam-car' and c.badge ~ '밴|휠체어|리프트')
  ), resolved as (
    select idx,hash from qualified
    union select idx,hash from exceptions
  ), agreed as (
    select idx,min(hash) hash from resolved group by idx having count(*)=1
  ), missing as (
    -- Only new clients that display the approximation label request substitutes.
    select r.* from requested r where r.fallback is not null
      and not exists(select from agreed a where a.idx=r.idx)
  ), available as materialized (
    select distinct e.payload->>'manufacturer_value' as make,
      translate(lower(e.payload->>'model_group_value'),' -()._·','') as family,
      translate(lower(e.payload->>'model_value'),' -()._·','') as generation,
      left(b.source_name,4) as photo,b.image_sha256 as hash
    from snote_catalog_private.active_model_images b
    join snote_catalog_private.catalog_entries e using(dataset_version,research_id)
    where exists(select from missing)
  ), substitutes as (
    -- Prefer the same model line, then the closest available silhouette.
    -- A future exact binding automatically supersedes this display choice.
    select distinct on (r.idx) r.idx,b.hash
    from missing r join available b on
      (r.make=b.make and (r.generation=b.generation or (r.family<>'' and r.family=b.family)))
      or b.photo=r.fallback or b.photo='0005'
    order by r.idx,case
      when r.make=b.make and r.generation=b.generation then 0
      when r.make=b.make and r.family=b.family and b.photo=r.fallback then 1
      when r.make=b.make and r.family=b.family then 2
      when b.photo=r.fallback then 3 else 4 end,b.photo,b.hash
  ), chosen as (
    select idx,hash,false as is_similar from agreed
    union all select idx,hash,true from substitutes
  )
  select coalesce(jsonb_agg(jsonb_build_object('idx', a.idx, 'similar', a.is_similar, 'webp',
           replace(encode(w.webp,'base64'),chr(10),'')) order by a.idx),'[]'::jsonb)
    into result from chosen a
    join snote_catalog_private.model_images i on i.image_sha256=a.hash
    join snote_catalog_private.model_image_webp w on w.image_sha256=a.hash
    where i.status='matched' or (i.status='conditional' and exists(
      select from exceptions x where x.idx=a.idx and x.hash=a.hash));
  return result;
end;
$function$;
commit;
