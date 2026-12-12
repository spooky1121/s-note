-- Remove only the newly added metadata RPC. Keep every catalog/data pointer intact.
-- To roll back the active dataset separately, use the existing reviewed
-- snote_catalog_private.activate_dataset(version, manifest_sha256) operation.
begin;
drop function if exists public.snote_vehicle_catalog_manifest();
drop function if exists snote_catalog_private.catalog_manifest();
notify pgrst, 'reload schema';
commit;
