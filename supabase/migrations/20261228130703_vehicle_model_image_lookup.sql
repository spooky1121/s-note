-- Only active members can load the approved reference images used by a list page.
begin;
create function snote_catalog_private.model_image_lookup(p_models jsonb)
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
  -- Do not discard unmatched trims before checking agreement. A missing grade
  -- must never turn a coupe into a convertible or select a high-roof van.
  with requested as (
    select q.ord-1 as idx, q.item as spec
    from pg_catalog.jsonb_array_elements(p_models) with ordinality as q(item,ord)
    where pg_catalog.jsonb_typeof(q.item)='object'
      and q.item->>'make' <> '' and q.item->>'generation' <> ''
  ), matched as (
    select r.idx, min(b.image_sha256) as hash
    from requested r
    join snote_catalog_private.catalog_entries e
      on e.payload->>'manufacturer_value'=r.spec->>'make'
      and e.payload->>'model_value'=r.spec->>'generation'
    join snote_catalog_private.active_dataset a
      on a.dataset_version=e.dataset_version and a.singleton and a.activated_at is not null
    left join snote_catalog_private.model_image_entries b
      on b.dataset_version=e.dataset_version and b.research_id=e.research_id
    where (coalesce(r.spec->>'version','')='' or r.spec->>'version'=e.dataset_version)
      and (coalesce(r.spec->>'id','')='' or r.spec->>'id'=e.research_id)
      and (coalesce(r.spec->>'family','')='' or r.spec->>'family'=e.payload->>'model_group_value')
      and (coalesce(r.spec->>'grade','')='' or r.spec->>'grade'=
           pg_catalog.btrim(pg_catalog.regexp_replace(e.payload->>'badge_value','[[:space:]]+',' ','g')))
      and (coalesce(r.spec->>'subgrade','')='' or r.spec->>'subgrade'=e.payload->>'badge_detail_value')
    group by r.idx
    having count(*)=count(b.image_sha256) and min(b.image_sha256)=max(b.image_sha256)
  )
  select coalesce(jsonb_agg(jsonb_build_object('idx', m.idx, 'webp',
           pg_catalog.replace(pg_catalog.encode(w.webp,'base64'),chr(10),'')) order by m.idx),'[]'::jsonb)
    into result from matched m
    join snote_catalog_private.model_images i on i.image_sha256=m.hash and i.status='matched'
    join snote_catalog_private.model_image_webp w on w.image_sha256=m.hash;
  return result;
end;
$function$;

create function public.snote_vehicle_model_images(p_models jsonb)
returns jsonb language sql security invoker set search_path = ''
as $function$ select snote_catalog_private.model_image_lookup(p_models); $function$;

revoke all on function snote_catalog_private.model_image_lookup(jsonb),
  public.snote_vehicle_model_images(jsonb) from public, anon, authenticated, service_role;
grant execute on function snote_catalog_private.model_image_lookup(jsonb),
  public.snote_vehicle_model_images(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
