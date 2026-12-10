-- Return only the immutable active catalog identity; never download entry payloads.
-- Existing activation, research/custom RPCs, vehicle rows and table ACLs stay intact.
begin;

create or replace function snote_catalog_private.catalog_manifest()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_manifest jsonb;
begin
  -- Use the same actual active membership check as the existing catalog reader.
  -- JWT company/role metadata does not choose a catalog or bypass membership.
  perform 1 from snote_taxonomy_private.member(false);
  select pg_catalog.jsonb_build_object(
      'dataset_version', dataset.dataset_version,
      'manifest_sha256', dataset.manifest_sha256,
      'entry_count', dataset.expected_count
    ) into v_manifest
    from snote_catalog_private.active_dataset as active
    join snote_catalog_private.datasets as dataset using(dataset_version)
    where active.singleton and active.activated_at is not null
      and dataset.activated_at is not null;
  if not found then
    raise exception 'The vehicle catalog is not active yet.' using errcode = '55000';
  end if;
  return v_manifest;
end;
$function$;

create or replace function public.snote_vehicle_catalog_manifest()
returns jsonb language sql security invoker set search_path = ''
as $function$ select snote_catalog_private.catalog_manifest(); $function$;

revoke all on function snote_catalog_private.catalog_manifest() from public, anon, authenticated, service_role;
revoke all on function public.snote_vehicle_catalog_manifest() from public, anon, authenticated, service_role;
-- Invoker wrappers need schema USAGE; it does not grant any table privileges.
grant usage on schema snote_catalog_private to authenticated;
grant execute on function snote_catalog_private.catalog_manifest() to authenticated;
grant execute on function public.snote_vehicle_catalog_manifest() to authenticated;
notify pgrst, 'reload schema';
commit;
