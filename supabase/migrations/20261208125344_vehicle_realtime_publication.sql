begin;

-- Realtime is only an invalidation signal. Existing SELECT grants and RLS
-- still decide who may receive INSERT/UPDATE events and re-read vehicle data.
-- Keep publication flags, replica identities, policies and table grants intact.
do $$
begin
 if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
  raise exception 'supabase_realtime publication is required';
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='zc_datasets') then
  alter publication supabase_realtime add table public.zc_datasets;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='zc_media') then
  alter publication supabase_realtime add table public.zc_media;
 end if;
end;$$;

commit;
