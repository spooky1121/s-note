-- OWNER-ONLY, ONE-TIME DATA REPLACEMENT. This is not an automatic migration.
-- Substitute all three VERIFIED placeholders only after the complete Bravi
-- runtime document has passed its source/identity/byte/hash checks. An unchanged
-- placeholder cannot execute. No credential, private row or vehicle value belongs here.
-- The previous catalog versions are intentionally unrecoverable through the
-- activation pointer after commit; restoring them requires explicitly restaging
-- their original public source bytes. Before commit any failure rolls back all
-- deletions, the activation pointer and the temporary trigger-state changes.
begin;
set local search_path = '';
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $catalog_replacement_purge$
declare
  verified_version constant text := '{{VERIFIED_DATASET_VERSION}}';
  verified_hash constant text := '{{VERIFIED_MANIFEST_SHA256}}';
  verified_count constant integer := {{VERIFIED_ENTRY_COUNT}};
  target_tables constant oid[] := array[
    'snote_catalog_private.datasets'::regclass,
    'snote_catalog_private.catalog_entries'::regclass,
    'snote_catalog_private.active_dataset'::regclass,
    'snote_catalog_private.legacy_entries'::regclass,
    'snote_catalog_private.legacy_backup_manifest'::regclass,
    'snote_catalog_private.custom_entries'::regclass,
    'public.zc_vehicle_taxonomy'::regclass
  ];
  boundary_before jsonb;
  boundary_after jsonb;
  runtime_document jsonb;
  activation jsonb;
  deleted_entries bigint;
  deleted_datasets bigint;
  deleted_legacy_entries bigint;
  deleted_legacy_manifest bigint;
  deleted_public_entries bigint;
  deleted_custom_entries bigint;
begin
  if verified_version is distinct from 'bravi-20261210-v1'
    or verified_hash !~ '^[a-f0-9]{64}$'
    or verified_count not between 1 and 50000 then
    raise exception 'CATALOG_PURGE_TARGET_INVALID' using errcode = '22023';
  end if;
  if current_user in ('anon','authenticated','service_role')
    or (select count(*) from pg_catalog.pg_class where oid = any(target_tables)
      and pg_catalog.pg_get_userbyid(relowner) = current_user) <> 7 then
    raise exception 'CATALOG_PURGE_OWNER_REQUIRED' using errcode = '42501';
  end if;

  -- Prevent a simultaneous stage, activation, manual registration or read from
  -- observing the cutover halfway through. No operational table is locked here.
  lock table snote_catalog_private.datasets,
    snote_catalog_private.catalog_entries,
    snote_catalog_private.active_dataset,
    snote_catalog_private.legacy_entries,
    snote_catalog_private.legacy_backup_manifest,
    snote_catalog_private.custom_entries,
    public.zc_vehicle_taxonomy in access exclusive mode;

  -- Stop rather than disable an unexpected trigger or follow an operational FK.
  if (select count(*) from pg_catalog.pg_trigger where tgrelid = any(target_tables) and not tgisinternal) <> 6
    or exists (
      select 1 from pg_catalog.pg_trigger where tgrelid = any(target_tables) and not tgisinternal
      and (tgenabled <> 'O' or not (
        (tgrelid = 'snote_catalog_private.datasets'::regclass and tgname = 'datasets_immutable'
          and tgfoid = 'snote_catalog_private.reject_activated_change()'::regprocedure)
        or (tgrelid = 'snote_catalog_private.catalog_entries'::regclass and tgname = 'catalog_entries_immutable'
          and tgfoid = 'snote_catalog_private.reject_activated_change()'::regprocedure)
        or (tgrelid = 'snote_catalog_private.datasets'::regclass and tgname = 'datasets_no_truncate'
          and tgfoid = 'snote_catalog_private.reject_catalog_truncate()'::regprocedure)
        or (tgrelid = 'snote_catalog_private.catalog_entries'::regclass and tgname = 'catalog_entries_no_truncate'
          and tgfoid = 'snote_catalog_private.reject_catalog_truncate()'::regprocedure)
        or (tgrelid = 'snote_catalog_private.legacy_entries'::regclass and tgname = 'legacy_entries_immutable'
          and tgfoid = 'snote_catalog_private.reject_legacy_change()'::regprocedure)
        or (tgrelid = 'snote_catalog_private.legacy_backup_manifest'::regclass and tgname = 'legacy_manifest_immutable'
          and tgfoid = 'snote_catalog_private.reject_legacy_change()'::regprocedure)
      ))
    ) then
    raise exception 'CATALOG_PURGE_TRIGGER_CHANGED' using errcode = '55000';
  end if;
  if (select count(*) from pg_catalog.pg_constraint where contype = 'f'
      and (conrelid = any(target_tables) or confrelid = any(target_tables))) <> 4
    or exists (
      select 1 from pg_catalog.pg_constraint where contype = 'f'
      and (conrelid = any(target_tables) or confrelid = any(target_tables))
      and not (
        (conrelid in ('snote_catalog_private.active_dataset'::regclass,'snote_catalog_private.catalog_entries'::regclass)
          and confrelid = 'snote_catalog_private.datasets'::regclass and confdeltype = 'a' and confupdtype = 'a')
        or (conrelid in ('snote_catalog_private.custom_entries'::regclass,'public.zc_vehicle_taxonomy'::regclass)
          and confrelid = 'public.zc_companies'::regclass and confdeltype = 'c' and confupdtype = 'a')
      )
    ) then
    raise exception 'CATALOG_PURGE_RELATION_CHANGED' using errcode = '55000';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_proc where oid = 'snote_catalog_private.activate_dataset(text,text)'::regprocedure
      and md5(prosrc) = '0f3837384376391fdd22ade59330120e'
      and not prosecdef and proconfig @> array['search_path=""']
      and pg_catalog.pg_get_userbyid(proowner) = current_user
  ) or pg_catalog.has_function_privilege('anon','snote_catalog_private.activate_dataset(text,text)','EXECUTE')
    or pg_catalog.has_function_privilege('authenticated','snote_catalog_private.activate_dataset(text,text)','EXECUTE')
    or pg_catalog.has_function_privilege('service_role','snote_catalog_private.activate_dataset(text,text)','EXECUTE') then
    raise exception 'CATALOG_PURGE_ACTIVATOR_CHANGED' using errcode = '55000';
  end if;

  select jsonb_build_object(
    'tables',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',relowner,'acl',relacl,'rls',relrowsecurity,'force',relforcerowsecurity) order by oid)
      from pg_catalog.pg_class where oid = any(target_tables)),
    'schemas',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',nspowner,'acl',nspacl) order by oid)
      from pg_catalog.pg_namespace where nspname in ('public','snote_catalog_private','snote_taxonomy_private')),
    'functions',(select jsonb_agg(jsonb_build_object('oid',p.oid,'owner',p.proowner,'acl',p.proacl,'definer',p.prosecdef,'config',p.proconfig,'body',md5(p.prosrc)) order by p.oid)
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('snote_catalog_private','snote_taxonomy_private')
        or n.nspname = 'public' and p.proname in ('snote_research_vehicle_catalog_list','snote_vehicle_catalog_manifest','snote_vehicle_taxonomy_list','snote_vehicle_taxonomy_upsert')),
    'triggers',(select jsonb_agg(jsonb_build_object('oid',oid,'table',tgrelid,'function',tgfoid,'type',tgtype,'enabled',tgenabled::text) order by oid)
      from pg_catalog.pg_trigger where tgrelid = any(target_tables)),
    'policies',(select jsonb_agg(to_jsonb(policy) order by schemaname,tablename,policyname) from pg_catalog.pg_policies policy
      where schemaname in ('snote_catalog_private','snote_taxonomy_private') or schemaname = 'public' and tablename = 'zc_vehicle_taxonomy')
  ) into boundary_before;

  select raw_document::jsonb into runtime_document from snote_catalog_private.datasets
    where dataset_version = verified_version and manifest_sha256 = verified_hash and expected_count = verified_count;
  if not found or runtime_document->>'catalogVersion' is distinct from verified_version
    or runtime_document->>'provider' is distinct from 'bravi_encar_api'
    or runtime_document->>'sourceUrl' is distinct from 'https://api2.bravi.co.kr/catalog-flat'
    or runtime_document#>>'{selectionPolicy,mode}' is distinct from 'replace_legacy_catalog'
    or runtime_document#>'{selectionPolicy,allProviderRowsIncluded}' is distinct from 'true'::jsonb
    or runtime_document#>'{selectionPolicy,legacyFallback}' is distinct from 'false'::jsonb
    or runtime_document->'recordFilteringApplied' is distinct from 'false'::jsonb then
    raise exception 'CATALOG_PURGE_SOURCE_INVALID' using errcode = '22023';
  end if;
  -- This existing owner-only finalizer verifies the exact raw bytes/SHA, schema,
  -- declared and actual record counts, IDs, ordinals and each complete payload.
  activation := snote_catalog_private.activate_dataset(verified_version,verified_hash);
  if activation->>'dataset_version' is distinct from verified_version
    or activation->>'manifest_sha256' is distinct from verified_hash
    or (activation->>'entry_count')::integer is distinct from verified_count
    or not exists(select 1 from snote_catalog_private.active_dataset active
      join snote_catalog_private.datasets dataset using(dataset_version)
      where active.singleton and active.dataset_version = verified_version
        and active.activated_at is not null and dataset.activated_at is not null
        and dataset.manifest_sha256 = verified_hash and dataset.expected_count = verified_count) then
    raise exception 'CATALOG_PURGE_ACTIVATION_MISMATCH' using errcode = '55000';
  end if;

  -- Disable only these four immutable-data guards, not FK/system triggers.
  alter table snote_catalog_private.catalog_entries disable trigger catalog_entries_immutable;
  alter table snote_catalog_private.datasets disable trigger datasets_immutable;
  alter table snote_catalog_private.legacy_entries disable trigger legacy_entries_immutable;
  alter table snote_catalog_private.legacy_backup_manifest disable trigger legacy_manifest_immutable;
  delete from snote_catalog_private.catalog_entries where dataset_version <> verified_version;
  get diagnostics deleted_entries = row_count;
  delete from snote_catalog_private.datasets where dataset_version <> verified_version;
  get diagnostics deleted_datasets = row_count;
  delete from snote_catalog_private.legacy_entries;
  get diagnostics deleted_legacy_entries = row_count;
  delete from snote_catalog_private.legacy_backup_manifest;
  get diagnostics deleted_legacy_manifest = row_count;
  delete from public.zc_vehicle_taxonomy;
  get diagnostics deleted_public_entries = row_count;
  delete from snote_catalog_private.custom_entries;
  get diagnostics deleted_custom_entries = row_count;
  alter table snote_catalog_private.catalog_entries enable trigger catalog_entries_immutable;
  alter table snote_catalog_private.datasets enable trigger datasets_immutable;
  alter table snote_catalog_private.legacy_entries enable trigger legacy_entries_immutable;
  alter table snote_catalog_private.legacy_backup_manifest enable trigger legacy_manifest_immutable;

  if (select count(*) from snote_catalog_private.datasets) <> 1
    or (select count(*) from snote_catalog_private.catalog_entries) <> verified_count
    or exists(select 1 from snote_catalog_private.catalog_entries where dataset_version <> verified_version)
    or exists(select 1 from snote_catalog_private.legacy_entries)
    or exists(select 1 from snote_catalog_private.legacy_backup_manifest)
    or exists(select 1 from public.zc_vehicle_taxonomy)
    or exists(select 1 from snote_catalog_private.custom_entries)
    or not exists(select 1 from snote_catalog_private.active_dataset active
      join snote_catalog_private.datasets dataset using(dataset_version)
      where active.singleton and active.dataset_version = verified_version
        and active.activated_at is not null and dataset.activated_at is not null
        and dataset.manifest_sha256 = verified_hash and dataset.expected_count = verified_count
        and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(dataset.raw_document,'UTF8')),'hex') = verified_hash) then
    raise exception 'CATALOG_PURGE_RESULT_MISMATCH' using errcode = '55000';
  end if;

  select jsonb_build_object(
    'tables',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',relowner,'acl',relacl,'rls',relrowsecurity,'force',relforcerowsecurity) order by oid)
      from pg_catalog.pg_class where oid = any(target_tables)),
    'schemas',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',nspowner,'acl',nspacl) order by oid)
      from pg_catalog.pg_namespace where nspname in ('public','snote_catalog_private','snote_taxonomy_private')),
    'functions',(select jsonb_agg(jsonb_build_object('oid',p.oid,'owner',p.proowner,'acl',p.proacl,'definer',p.prosecdef,'config',p.proconfig,'body',md5(p.prosrc)) order by p.oid)
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('snote_catalog_private','snote_taxonomy_private')
        or n.nspname = 'public' and p.proname in ('snote_research_vehicle_catalog_list','snote_vehicle_catalog_manifest','snote_vehicle_taxonomy_list','snote_vehicle_taxonomy_upsert')),
    'triggers',(select jsonb_agg(jsonb_build_object('oid',oid,'table',tgrelid,'function',tgfoid,'type',tgtype,'enabled',tgenabled::text) order by oid)
      from pg_catalog.pg_trigger where tgrelid = any(target_tables)),
    'policies',(select jsonb_agg(to_jsonb(policy) order by schemaname,tablename,policyname) from pg_catalog.pg_policies policy
      where schemaname in ('snote_catalog_private','snote_taxonomy_private') or schemaname = 'public' and tablename = 'zc_vehicle_taxonomy')
  ) into boundary_after;
  if boundary_after is distinct from boundary_before then
    raise exception 'CATALOG_PURGE_BOUNDARY_CHANGED' using errcode = '55000';
  end if;
  raise notice 'CATALOG_REPLACEMENT_PURGE_OK version=% count=% deletedEntries=% deletedVersions=% deletedLegacy=% deletedLegacyManifest=% deletedPublicChoices=% deletedCustomChoices=%',
    verified_version,verified_count,deleted_entries,deleted_datasets,deleted_legacy_entries,deleted_legacy_manifest,deleted_public_entries,deleted_custom_entries;
end;
$catalog_replacement_purge$;
commit;
